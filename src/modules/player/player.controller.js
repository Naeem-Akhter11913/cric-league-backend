const mongoose = require('mongoose');
const { Player, User } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const { ROLES } = require('../../utils/constants');

// GET /players/me   (the player's own profile + the group he belongs to)
const getMyProfile = catchAsync(async (req, res) => {
  const player = await Player.findOne({ userId: req.user.id })
    .populate('userId', 'name email phone avatarUrl')
    .populate('forPlayer', 'name role');
  if (!player) throw new ApiError(404, 'Player profile not found');
  apiResponse(res, 200, 'Player profile fetched', player);
});

// the profile is created at registration, so this only ever UPDATES (no upsert, no strict:false)
const updateMyProfile = catchAsync(async (req, res) => {
  const player = await Player.findOneAndUpdate(
    { userId: req.user.id },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!player) throw new ApiError(404, 'Player profile not found');
  apiResponse(res, 200, 'Player profile updated', player);
});

// GET /players/:id
// Allowed: the player himself, and a captain / organizer for a player who is in THEIR group
// or who belongs to nobody (an outsider they may invite). Everyone else gets a 404.
const getById = catchAsync(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid player id');
  const player = await Player.findById(req.params.id).select('-personalInfo.dob').populate('userId', 'name avatarUrl').lean();
  if (!player) throw new ApiError(404, 'Player not found');

  const user = req.user;
  const isSelf = String(player.userId?._id) === String(user.id);
  const isOwner =
    [ROLES.TEAM, ROLES.ORGANIZER].includes(user.role) &&
    (!player.forPlayer || String(player.forPlayer) === String(user.id));
  if (!isSelf && !isOwner) throw new ApiError(404, 'Player not found'); // 404, not 403: do not reveal that he exists

  const { forPlayer, ...safe } = player;
  apiResponse(res, 200, 'Player fetched', { ...safe, inMyGroup: isOwner && !!forPlayer });
});

// Captains use it to find free agents; contact details are not exposed.
const list = catchAsync(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const { available, playerType, search } = req.query;

  const filter = { status: 'active' };
  if (available === 'true') {
    // filter.currentTeam = null;
    filter.forPlayer = null;
    filter.availability = 'Available';
  }
  if (playerType) filter.playerType = playerType;
  if (search && search.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    const users = await User.find({ role: 'player', name: rx }).select('_id').lean();
    filter.userId = { $in: users.map((u) => u._id) };
  }

  const [items, total] = await Promise.all([
    Player.find(filter)
      .select('-forPlayer -personalInfo.dob')
      .populate('userId', 'name avatarUrl')
      // .populate('currentTeam', 'name logoUrl')
      .populate('forPlayer', 'name role')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Player.countDocuments(filter),
  ]);
  apiResponse(res, 200, 'Players fetched', { items, total, page, limit });
});

module.exports = { getMyProfile, updateMyProfile, getById, list };
