const mongoose = require('mongoose');
const { Team, Player, PlayingXI, JoinRequest, TournamentSquad, Match } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');

const ROSTER_POPULATE = {
  path: 'players',
  select: 'playerType battingStyle bowlingStyle userId',
  populate: { path: 'userId', select: 'name avatarUrl' },
};
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// POST /teams   (role: team)  - the captain creates THEIR team (one per captain)
const createTeam = catchAsync(async (req, res) => {
  if (await Team.exists({ managerId: req.user.id })) throw new ApiError(409, 'You already have a team');
  try {
    const team = await Team.create({ ...req.body, managerId: req.user.id });
    apiResponse(res, 201, 'Team created', team);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'A team with this name already exists');
    throw err;
  }
});

// GET /teams/me
const getMyTeam = catchAsync(async (req, res) => {
  const team = await Team.findOne({ managerId: req.user.id }).populate(ROSTER_POPULATE).populate('homeVenue', 'name city');
  if (!team) throw new ApiError(404, 'You have not created a team yet');
  apiResponse(res, 200, 'Team fetched', team);
});

// PATCH /teams/me
const updateMyTeam = catchAsync(async (req, res) => {
  try {
    const team = await Team.findOneAndUpdate({ managerId: req.user.id }, { $set: req.body }, { new: true, runValidators: true });
    if (!team) throw new ApiError(404, 'You have not created a team yet');
    apiResponse(res, 200, 'Team updated', team);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'A team with this name already exists');
    throw err;
  }
});

// DELETE /teams/me
const deleteMyTeam = catchAsync(async (req, res) => {
  const team = await Team.findOne({ managerId: req.user.id });
  if (!team) throw new ApiError(404, 'You have not created a team yet');

  const [openEntry, openMatch] = await Promise.all([
    TournamentSquad.exists({ teamId: team._id, approvalStatus: { $in: ['pending', 'approved'] } }),
    Match.exists({ $or: [{ teamA: team._id }, { teamB: team._id }], status: { $in: ['scheduled', 'toss_done', 'live', 'innings_break'] } }),
  ]);
  if (openEntry || openMatch) {
    throw new ApiError(409, 'Withdraw from your tournaments and finish/cancel your matches before deleting the team');
  }

  await Player.updateMany({ currentTeam: team._id }, { $set: { currentTeam: null } }); // free the players
  await Promise.all([
    PlayingXI.deleteMany({ teamId: team._id }),
    JoinRequest.updateMany({ teamId: team._id, status: 'pending' }, { $set: { status: 'cancelled', decidedAt: new Date() } }),
    team.deleteOne(),
  ]);
  apiResponse(res, 200, 'Team deleted');
});

// GET /teams?search=&page=&limit=   (any logged-in user: players browse teams to join)
const list = catchAsync(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = { status: 'active' };
  if (req.query.search && req.query.search.trim()) filter.name = new RegExp(escapeRegex(req.query.search.trim()), 'i');

  const [rows, total] = await Promise.all([
    Team.find(filter).select('name logoUrl players homeVenue').sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Team.countDocuments(filter),
  ]);
  const items = rows.map(({ players, ...t }) => ({ ...t, playerCount: (players || []).length }));
  apiResponse(res, 200, 'Teams fetched', { items, total, page, limit });
});

const getById = catchAsync(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid team id');
  const team = await Team.findById(req.params.id).select('-managerId').populate(ROSTER_POPULATE);
  if (!team) throw new ApiError(404, 'Team not found');
  apiResponse(res, 200, 'Team fetched', team);
});

// GET /teams/stats   (organizer)
const stats = catchAsync(async (req, res) => {
  const [byStatus, entered, largest] = await Promise.all([
    Team.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    TournamentSquad.distinct('teamId', { approvalStatus: 'approved' }),
    Team.aggregate([
      { $project: { name: 1, playerCount: { $size: { $ifNull: ['$players', []] } } } },
      { $sort: { playerCount: -1, name: 1 } },
      { $limit: 1 },
    ]),
  ]);
  const c = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  apiResponse(res, 200, 'Team stats', {
    totalTeams: byStatus.reduce((n, s) => n + s.count, 0),
    activeTeams: c.active || 0,
    inactiveTeams: c.inactive || 0,
    blockedTeams: c.blocked || 0,
    teamsInTournaments: entered.length,
    largestSquad: largest[0] || null,
  });
});

module.exports = { createTeam, getMyTeam, updateMyTeam, deleteMyTeam, list, getById, stats };
