const mongoose = require('mongoose');
const { GroupRequest, Player, User } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const { ROLES } = require('../../utils/constants');
const { addToGroup, removeFromGroup } = require('./group.service');

/*  GROUP = all players whose Player.forPlayer is one captain's or one organizer's user id.
 *  A player is in at most ONE group.  Players with forPlayer = null are "outsiders".
 *  GroupRequest holds both directions:   initiatedBy 'player' -> owner decides
 *                                        initiatedBy 'owner'  -> player decides              */

const OWNER_ROLES = [ROLES.TEAM, ROLES.ORGANIZER];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageOf = (req, def = 20) => ({
  page: Math.max(1, Number(req.query.page) || 1),
  limit: Math.min(100, Math.max(1, Number(req.query.limit) || def)),
});

const myPlayer = async (userId) => {
  const p = await Player.findOne({ userId });
  if (!p) throw new ApiError(404, 'Player profile not found');
  return p;
};
// every player field a captain/organizer may see (never date of birth or contact details)
const PLAYER_PUBLIC = 'playerType battingStyle bowlingStyle isWicketKeeper availability personalInfo.city personalInfo.country forPlayer';
const withName = { path: 'userId', select: 'name avatarUrl' };

// the player became a member: close every other open request / invitation of that player
const closeOtherOpenOnes = (playerId) =>
  GroupRequest.updateMany({ playerId, status: 'pending' }, { $set: { status: 'cancelled', decidedAt: new Date() } });

/* ======================= PLAYER: find a group, ask to join ======================= */

// GET /groups/mine  -> my group (or null)
const myGroup = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const owner = player.forPlayer ? await User.findById(player.forPlayer).select('name role') : null;
  apiResponse(res, 200, 'My group', owner && { _id: owner._id, name: owner.name, role: owner.role });
});

// GET /groups/directory?search=&page=&limit=   names + member count only. No teams, matches, emails.
const directory = catchAsync(async (req, res) => {
  const { page, limit } = pageOf(req, 20);
  const filter = { role: { $in: OWNER_ROLES }, status: 'approved' };
  if (req.query.search?.trim()) filter.name = new RegExp(escapeRegex(req.query.search.trim()), 'i');

  const [owners, total] = await Promise.all([
    User.find(filter).select('name role').sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  const counts = await Player.aggregate([
    { $match: { forPlayer: { $in: owners.map((o) => o._id) } } },
    { $group: { _id: '$forPlayer', n: { $sum: 1 } } },
  ]);
  const countOf = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  const items = owners.map((o) => ({ _id: o._id, name: o.name, role: o.role, memberCount: countOf[String(o._id)] || 0 }));
  apiResponse(res, 200, 'Groups', { items, total, page, limit });
});

// POST /groups/requests { ownerId, message? }
const sendRequest = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  if (player.status !== 'active') throw new ApiError(403, 'Your player profile is suspended');
  if (player.forPlayer) throw new ApiError(409, 'You already belong to a group. Leave it first.');

  const owner = await User.findOne({ _id: req.body.ownerId, role: { $in: OWNER_ROLES }, status: 'approved' }).select('_id');
  if (!owner) throw new ApiError(404, 'Captain / organizer not found');

  try {
    const request = await GroupRequest.create({ playerId: player._id, ownerId: owner._id, initiatedBy: 'player', message: req.body.message });
    apiResponse(res, 201, 'Request sent', request);
  } catch (err) {
    if (err.code === 11000) {
      const existing = await GroupRequest.findOne({ playerId: player._id, ownerId: owner._id, status: 'pending' });
      throw new ApiError(409, existing?.initiatedBy === 'owner'
        ? 'They already invited you. Accept the invitation instead.'
        : 'You already sent a request');
    }
    throw err;
  }
});

// GET /groups/requests/mine
const myRequests = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const items = await GroupRequest.find({ playerId: player._id, initiatedBy: 'player' })
    .populate('ownerId', 'name role').sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'My requests', items);
});

// PATCH /groups/requests/:id/cancel
const cancelMyRequest = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const r = await GroupRequest.findOneAndUpdate(
    { _id: req.params.id, playerId: player._id, initiatedBy: 'player', status: 'pending' },
    { $set: { status: 'cancelled', decidedAt: new Date() } }, { new: true });
  if (!r) throw new ApiError(404, 'Pending request not found');
  apiResponse(res, 200, 'Request cancelled', r);
});

// POST /groups/leave
const leaveGroup = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  if (!player.forPlayer) throw new ApiError(409, 'You do not belong to a group');
  await removeFromGroup(player._id, player.forPlayer);
  apiResponse(res, 200, 'You left the group');
});

/* ======================= PLAYER: invitations from owners ======================= */

// GET /groups/invites/mine?status=pending
const myInvites = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const items = await GroupRequest.find({ playerId: player._id, initiatedBy: 'owner', status: req.query.status || 'pending' })
    .populate('ownerId', 'name role').sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'My invitations', items);
});

const answerInvite = (accept) =>
  catchAsync(async (req, res) => {
    const player = await myPlayer(req.user.id);
    const invite = await GroupRequest.findOne({ _id: req.params.id, playerId: player._id, initiatedBy: 'owner', status: 'pending' });
    if (!invite) throw new ApiError(404, 'Pending invitation not found');

    if (!accept) {
      invite.status = 'rejected';
      invite.decidedAt = new Date();
      await invite.save();
      return apiResponse(res, 200, 'Invitation declined', invite);
    }
    try {
      await addToGroup(player._id, invite.ownerId);
    } catch (err) {
      if (err.statusCode === 409) { invite.status = 'cancelled'; invite.decidedAt = new Date(); await invite.save(); }
      throw err;
    }
    invite.status = 'approved';
    invite.decidedAt = new Date();
    await invite.save();
    await closeOtherOpenOnes(player._id);
    apiResponse(res, 200, 'You joined the group', invite);
  });

/* ============== OWNER (captain / organizer): internal + outside players ============== */

// GET /groups/members?search=&page=&limit=       PAGE 1: internal players
const members = catchAsync(async (req, res) => {
  const { page, limit } = pageOf(req, 50);
  const filter = { forPlayer: req.user.id };
  if (req.query.search?.trim()) {
    const ids = await User.find({ role: ROLES.PLAYER, name: new RegExp(escapeRegex(req.query.search.trim()), 'i') }).distinct('_id');
    filter.userId = { $in: ids };
  }
  const [items, total] = await Promise.all([
    Player.find(filter).select(PLAYER_PUBLIC).populate(withName).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Player.countDocuments(filter),
  ]);
  apiResponse(res, 200, 'Internal players', { items, total, page, limit });
});

// DELETE /groups/members/:playerId     remove anytime
const removeMember = catchAsync(async (req, res) => {
  await removeFromGroup(req.params.playerId, req.user.id);
  apiResponse(res, 200, 'Player removed from your group');
});

// GET /groups/outsiders?search=&playerType=&page=&limit=       PAGE 2: players that belong to nobody
const outsiders = catchAsync(async (req, res) => {
  const { page, limit } = pageOf(req, 20);
  const filter = { forPlayer: null, status: 'active' };
  if (req.query.playerType) filter.playerType = req.query.playerType;
  if (req.query.search?.trim()) {
    const ids = await User.find({ role: ROLES.PLAYER, name: new RegExp(escapeRegex(req.query.search.trim()), 'i') }).distinct('_id');
    filter.userId = { $in: ids };
  }
  const [items, total] = await Promise.all([
    Player.find(filter).select(PLAYER_PUBLIC).populate(withName).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Player.countDocuments(filter),
  ]);
  apiResponse(res, 200, 'Outside players', { items, total, page, limit });
});

// GET /groups/requests/incoming?status=pending      players who asked to join MY group
const incomingRequests = catchAsync(async (req, res) => {
  const items = await GroupRequest.find({ ownerId: req.user.id, initiatedBy: 'player', status: req.query.status || 'pending' })
    .populate({ path: 'playerId', select: PLAYER_PUBLIC, populate: withName }).sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'Join requests', items);
});

const decideRequest = (approve) =>
  catchAsync(async (req, res) => {
    const request = await GroupRequest.findOne({ _id: req.params.id, ownerId: req.user.id, initiatedBy: 'player', status: 'pending' });
    if (!request) throw new ApiError(404, 'Pending request not found');

    if (!approve) {
      request.status = 'rejected';
      request.decidedAt = new Date();
      await request.save();
      return apiResponse(res, 200, 'Request rejected', request);
    }
    try {
      await addToGroup(request.playerId, req.user.id);
    } catch (err) {
      if (err.statusCode === 409) { request.status = 'cancelled'; request.decidedAt = new Date(); await request.save(); }
      throw err;
    }
    request.status = 'approved';
    request.decidedAt = new Date();
    await request.save();
    await closeOtherOpenOnes(request.playerId);
    apiResponse(res, 200, 'Player added to your group', request);
  });

// POST /groups/invites { playerId, message? }
const sendInvite = catchAsync(async (req, res) => {
  const player = await Player.findOne({ _id: req.body.playerId, status: 'active' });
  if (!player) throw new ApiError(404, 'Player not found');
  if (player.forPlayer) throw new ApiError(409, 'This player already belongs to a group');

  try {
    const invite = await GroupRequest.create({ playerId: player._id, ownerId: req.user.id, initiatedBy: 'owner', message: req.body.message });
    apiResponse(res, 201, 'Invitation sent', invite);
  } catch (err) {
    if (err.code === 11000) {
      const existing = await GroupRequest.findOne({ playerId: player._id, ownerId: req.user.id, status: 'pending' });
      throw new ApiError(409, existing?.initiatedBy === 'player'
        ? 'This player already asked to join. Approve the request in Join Requests.'
        : 'You already invited this player');
    }
    throw err;
  }
});

// GET /groups/invites/sent?status=pending
const sentInvites = catchAsync(async (req, res) => {
  const items = await GroupRequest.find({ ownerId: req.user.id, initiatedBy: 'owner', status: req.query.status || 'pending' })
    .populate({ path: 'playerId', select: 'playerType', populate: withName }).sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'Sent invitations', items);
});

// PATCH /groups/invites/:id/cancel
const cancelInvite = catchAsync(async (req, res) => {
  const r = await GroupRequest.findOneAndUpdate(
    { _id: req.params.id, ownerId: req.user.id, initiatedBy: 'owner', status: 'pending' },
    { $set: { status: 'cancelled', decidedAt: new Date() } }, { new: true });
  if (!r) throw new ApiError(404, 'Pending invitation not found');
  apiResponse(res, 200, 'Invitation cancelled', r);
});

module.exports = {
  myGroup, directory, sendRequest, myRequests, cancelMyRequest, leaveGroup, myInvites,
  acceptInvite: answerInvite(true), declineInvite: answerInvite(false),
  members, removeMember, outsiders, incomingRequests, approve: decideRequest(true), reject: decideRequest(false),
  sendInvite, sentInvites, cancelInvite,
};