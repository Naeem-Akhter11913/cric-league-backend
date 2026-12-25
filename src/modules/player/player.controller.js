const mongoose = require('mongoose');
const { Player, User } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getMyProfile = catchAsync(async (req, res) => {
  const player = await Player.findOne({ userId: req.user.id })
    .populate('userId', 'name email phone avatarUrl')
    // .populate('currentTeam', 'name logoUrl');
    .populate('forPlayer', 'name role')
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

const getById = catchAsync(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid player id');
  const player = await Player.findById(req.params.id)
    .select('-forPlayer -personalInfo.dob')
    .populate('userId', 'name avatarUrl')
    // .populate('currentTeam', 'name logoUrl');
    .populate('forPlayer', 'name role')
  if (!player) throw new ApiError(404, 'Player not found');
  apiResponse(res, 200, 'Player fetched', player);
});

// GET /players?available=true&playerType=bowler&search=ali&page=1&limit=20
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
