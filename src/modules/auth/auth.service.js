const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User, Player } = require('../../models');
const env = require('../../config/env');
const ApiError = require('../../utils/apiError');
const { ROLES, SELF_REGISTER_ROLES } = require('../../utils/constants');
const { default: mongoose } = require('mongoose');

// Which self-registered roles need a super_admin to approve them before they can log in.
// Flip organizer to true if you want to vet organizers by hand.
const NEEDS_APPROVAL = { [ROLES.PLAYER]: false, [ROLES.TEAM]: false, [ROLES.ORGANIZER]: false };

function generateTokens(user) {
  const accessToken = jwt.sign({ sub: String(user._id), role: user.role }, env.jwt.accessSecret, {
    expiresIn: env.jwt.accessExpiresIn,
  });
  const refreshToken = jwt.sign({ sub: String(user._id) }, env.jwt.refreshSecret, {
    expiresIn: env.jwt.refreshExpiresIn,
  });
  return { accessToken, refreshToken };
}

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, status: u.status });

async function register({ name, email, password, phone, role }) {
  // defence in depth: even if validation is bypassed, never create privileged roles here
  if (!SELF_REGISTER_ROLES.includes(role)) throw new ApiError(400, 'Invalid role');

  if (await User.exists({ email })) throw new ApiError(409, 'Email already registered');

  const user = await User.create({
    name,
    email,
    phone,
    role,
    passwordHash: await bcrypt.hash(password, 10),
    status: NEEDS_APPROVAL[role] ? 'pending' : 'approved',
  });

  // A player gets an (empty) player profile straight away, so "join a team" works at once.
  if (role === ROLES.PLAYER) {
    try {
      await Player.create({ userId: user._id });
    } catch (err) {
      await User.deleteOne({ _id: user._id }); // never leave a player-user without a profile
      throw err;
    }
  }
  return { user: publicUser(user) };
}

async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash +refreshTokens');
  // same message for "no such user" and "wrong password" (no account enumeration)
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  if (user.status === 'suspended') throw new ApiError(403, 'Account suspended');
  if (user.status === 'pending') throw new ApiError(403, 'Account is waiting for approval');

  const tokens = generateTokens(user);
  // keep only the 5 most recent sessions so the array cannot grow forever
  user.refreshTokens = [...user.refreshTokens, tokens.refreshToken].slice(-5);
  await user.save();

  return { user: publicUser(user), ...tokens };
}

async function refresh(refreshToken) {
  if (!refreshToken) throw new ApiError(401, 'Refresh token missing');
  let payload;
  try {
    payload = jwt.verify(refreshToken, env.jwt.refreshSecret);
  } catch (err) {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  const user = await User.findById(payload.sub).select('+refreshTokens');
  if (!user || !user.refreshTokens.includes(refreshToken)) {
    throw new ApiError(401, 'Refresh token not recognized');
  }
  if (user.status !== 'approved') throw new ApiError(403, 'Account is not active');

  const tokens = generateTokens(user);
  user.refreshTokens = user.refreshTokens.filter((t) => t !== refreshToken).concat(tokens.refreshToken).slice(-5);
  await user.save();

  return { tokens, userDetails: publicUser(user) };
}

async function logout(userId, refreshToken) {
  if (!refreshToken) return;
  await User.updateOne({ _id: userId }, { $pull: { refreshTokens: refreshToken } });
}



const createPlayer = async ({ name, email, forPlayer }) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    // 1. Check if email already exists
    const existingUser = await User.findOne({
      email: email.toLowerCase().trim(),
    }).session(session);

    if (existingUser) {
      throw new Error('Email is already registered');
    }

    // 2. Default password
    const password = '12345678';
    const passwordHash = await bcrypt.hash(password, 10);

    // 3. Create User
    const [user] = await User.create(
      [
        {
          name,
          email,
          passwordHash,
          role: 'player',
        },
      ],
      { session }
    );

    // 4. Create Player profile
    const [player] = await Player.create(
      [
        {
          userId: user._id,
          forPlayer: forPlayer || null,
        },
      ],
      { session }
    );

    await session.commitTransaction();

    return {
      user,
      player,
    };
  } catch (error) {
    await session.abortTransaction();

    // Handle duplicate email error (MongoDB)
    if (error.code === 11000) {
      throw new Error('Email is already registered');
    }

    throw error;
  } finally {
    await session.endSession();
  }
};


module.exports = { register, login, refresh, logout, generateTokens,createPlayer };
