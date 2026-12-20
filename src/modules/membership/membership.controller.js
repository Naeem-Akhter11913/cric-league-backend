const { JoinRequest, Player, Team } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const service = require('./membership.service');

const myPlayer = async (userId) => {
  const p = await Player.findOne({ userId });
  if (!p) throw new ApiError(404, 'Player profile not found');
  return p;
};
const myTeam = async (userId) => {
  const t = await Team.findOne({ managerId: userId });
  if (!t) throw new ApiError(404, 'You have not created a team yet');
  return t;
};

/* ------------------------------ PLAYER side ------------------------------ */

// POST /membership/requests  { teamId, message? }
const sendRequest = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  if (player.status !== 'active') throw new ApiError(403, 'Your player profile is suspended');
  if (player.currentTeam) throw new ApiError(409, 'You are already in a team. Leave it first.');

  const team = await Team.findById(req.body.teamId).select('status players');
  if (!team || team.status !== 'active') throw new ApiError(404, 'Team not found');
  if (team.players.length >= service.MAX_ROSTER) throw new ApiError(409, 'This team is full');

  try {
    const request = await JoinRequest.create({
      playerId: player._id,
      teamId: team._id,
      message: req.body.message,
    });
    apiResponse(res, 201, 'Join request sent', request);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'You already have a pending request for this team');
    throw err;
  }
});

// GET /membership/requests/mine
const myRequests = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const items = await JoinRequest.find({ playerId: player._id })
    .populate('teamId', 'name logoUrl')
    .sort({ createdAt: -1 })
    .lean();
  apiResponse(res, 200, 'Your join requests', items);
});

// PATCH /membership/requests/:id/cancel
const cancelRequest = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const request = await JoinRequest.findOneAndUpdate(
    { _id: req.params.id, playerId: player._id, status: 'pending' },
    { $set: { status: 'cancelled', decidedAt: new Date() } },
    { new: true }
  );
  if (!request) throw new ApiError(404, 'Pending request not found');
  apiResponse(res, 200, 'Request cancelled', request);
});

// POST /membership/leave
const leaveTeam = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  if (!player.currentTeam) throw new ApiError(409, 'You are not in a team');
  await service.removeFromTeam(player._id, player.currentTeam);
  apiResponse(res, 200, 'You left the team');
});

/* ------------------------------ CAPTAIN side ----------------------------- */

// GET /membership/requests/incoming?status=pending
const incomingRequests = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  const status = req.query.status || 'pending';
  const items = await JoinRequest.find({ teamId: team._id, status })
    .populate({ path: 'playerId', select: 'playerType battingStyle bowlingStyle currentTeam', populate: { path: 'userId', select: 'name avatarUrl' } })
    .sort({ createdAt: -1 })
    .lean();
  apiResponse(res, 200, 'Join requests', items);
});

const decide = (decision) =>
  catchAsync(async (req, res) => {
    const team = await myTeam(req.user.id);
    const request = await JoinRequest.findOne({ _id: req.params.id, teamId: team._id, status: 'pending' });
    if (!request) throw new ApiError(404, 'Pending request not found');

    if (decision === 'rejected') {
      request.status = 'rejected';
      request.decidedAt = new Date();
      await request.save();
      return apiResponse(res, 200, 'Request rejected', request);
    }

    try {
      await service.addToTeam(request.playerId, team);
    } catch (err) {
      // the player joined somewhere else in the meantime -> this request can never succeed
      if (err.statusCode === 409 && /already in a team/.test(err.message)) {
        request.status = 'cancelled';
        request.decidedAt = new Date();
        await request.save();
      }
      throw err;
    }

    request.status = 'approved';
    request.decidedAt = new Date();
    await request.save();
    // the player is now taken: close all their other open requests
    await JoinRequest.updateMany(
      { playerId: request.playerId, status: 'pending' },
      { $set: { status: 'cancelled', decidedAt: new Date() } }
    );
    apiResponse(res, 200, 'Player added to your team', request);
  });

// DELETE /membership/players/:playerId  (captain removes a player)
const removePlayer = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  if (!team.players.some((p) => String(p) === req.params.playerId)) {
    throw new ApiError(404, 'Player is not in your team');
  }
  await service.removeFromTeam(req.params.playerId, team._id);
  apiResponse(res, 200, 'Player removed from your team');
});

module.exports = {
  sendRequest, myRequests, cancelRequest, leaveTeam,
  incomingRequests, approve: decide('approved'), reject: decide('rejected'), removePlayer,
};
