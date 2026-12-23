// const { JoinRequest, Player, Team } = require('../../models');
// const catchAsync = require('../../utils/catchAsync');
// const apiResponse = require('../../utils/apiResponse');
// const ApiError = require('../../utils/apiError');
// const service = require('./membership.service');

// const myPlayer = async (userId) => {
//   const p = await Player.findOne({ userId });
//   if (!p) throw new ApiError(404, 'Player profile not found');
//   return p;
// };
// const myTeam = async (userId) => {
//   const t = await Team.findOne({ managerId: userId });
//   if (!t) throw new ApiError(404, 'You have not created a team yet');
//   return t;
// };

// /* ------------------------------ PLAYER side ------------------------------ */

// // POST /membership/requests  { teamId, message? }
// const sendRequest = catchAsync(async (req, res) => {
//   const player = await myPlayer(req.user.id);
//   if (player.status !== 'active') throw new ApiError(403, 'Your player profile is suspended');
//   if (player.currentTeam) throw new ApiError(409, 'You are already in a team. Leave it first.');

//   const team = await Team.findById(req.body.teamId).select('status players');
//   if (!team || team.status !== 'active') throw new ApiError(404, 'Team not found');
//   if (team.players.length >= service.MAX_ROSTER) throw new ApiError(409, 'This team is full');

//   try {
//     const request = await JoinRequest.create({
//       playerId: player._id,
//       teamId: team._id,
//       message: req.body.message,
//     });
//     apiResponse(res, 201, 'Join request sent', request);
//   } catch (err) {
//     if (err.code === 11000) throw new ApiError(409, 'You already have a pending request for this team');
//     throw err;
//   }
// });

// // GET /membership/requests/mine
// const myRequests = catchAsync(async (req, res) => {
//   const player = await myPlayer(req.user.id);
//   const items = await JoinRequest.find({ playerId: player._id })
//     .populate('teamId', 'name logoUrl')
//     .sort({ createdAt: -1 })
//     .lean();
//   apiResponse(res, 200, 'Your join requests', items);
// });

// // PATCH /membership/requests/:id/cancel
// const cancelRequest = catchAsync(async (req, res) => {
//   const player = await myPlayer(req.user.id);
//   const request = await JoinRequest.findOneAndUpdate(
//     { _id: req.params.id, playerId: player._id, status: 'pending' },
//     { $set: { status: 'cancelled', decidedAt: new Date() } },
//     { new: true }
//   );
//   if (!request) throw new ApiError(404, 'Pending request not found');
//   apiResponse(res, 200, 'Request cancelled', request);
// });

// // POST /membership/leave
// const leaveTeam = catchAsync(async (req, res) => {
//   const player = await myPlayer(req.user.id);
//   if (!player.currentTeam) throw new ApiError(409, 'You are not in a team');
//   await service.removeFromTeam(player._id, player.currentTeam);
//   apiResponse(res, 200, 'You left the team');
// });

// /* ------------------------------ CAPTAIN side ----------------------------- */

// // GET /membership/requests/incoming?status=pending
// const incomingRequests = catchAsync(async (req, res) => {
//   const team = await myTeam(req.user.id);
//   const status = req.query.status || 'pending';
//   const items = await JoinRequest.find({ teamId: team._id, status })
//     .populate({ path: 'playerId', select: 'playerType battingStyle bowlingStyle currentTeam', populate: { path: 'userId', select: 'name avatarUrl' } })
//     .sort({ createdAt: -1 })
//     .lean();
//   apiResponse(res, 200, 'Join requests', items);
// });

// const decide = (decision) =>
//   catchAsync(async (req, res) => {
//     const team = await myTeam(req.user.id);
//     const request = await JoinRequest.findOne({ _id: req.params.id, teamId: team._id, status: 'pending' });
//     if (!request) throw new ApiError(404, 'Pending request not found');

//     if (decision === 'rejected') {
//       request.status = 'rejected';
//       request.decidedAt = new Date();
//       await request.save();
//       return apiResponse(res, 200, 'Request rejected', request);
//     }

//     try {
//       await service.addToTeam(request.playerId, team);
//     } catch (err) {
//       // the player joined somewhere else in the meantime -> this request can never succeed
//       if (err.statusCode === 409 && /already in a team/.test(err.message)) {
//         request.status = 'cancelled';
//         request.decidedAt = new Date();
//         await request.save();
//       }
//       throw err;
//     }

//     request.status = 'approved';
//     request.decidedAt = new Date();
//     await request.save();
//     // the player is now taken: close all their other open requests
//     await JoinRequest.updateMany(
//       { playerId: request.playerId, status: 'pending' },
//       { $set: { status: 'cancelled', decidedAt: new Date() } }
//     );
//     apiResponse(res, 200, 'Player added to your team', request);
//   });

// // DELETE /membership/players/:playerId  (captain removes a player)
// const removePlayer = catchAsync(async (req, res) => {
//   const team = await myTeam(req.user.id);
//   if (!team.players.some((p) => String(p) === req.params.playerId)) {
//     throw new ApiError(404, 'Player is not in your team');
//   }
//   await service.removeFromTeam(req.params.playerId, team._id);
//   apiResponse(res, 200, 'Player removed from your team');
// });

// module.exports = {
//   sendRequest, myRequests, cancelRequest, leaveTeam,
//   incomingRequests, approve: decide('approved'), reject: decide('rejected'), removePlayer,
// };



const { JoinRequest, Player, Team } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const service = require('./membership.service');

/*  One collection (JoinRequest) holds both directions:
 *    initiatedBy 'player' -> the player asked to join, the CAPTAIN decides
 *    initiatedBy 'team'   -> the captain invited a free agent, the PLAYER decides   */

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
const closeOtherOpenOnes = (playerId) =>
  JoinRequest.updateMany({ playerId, status: 'pending' }, { $set: { status: 'cancelled', decidedAt: new Date() } });

/* ============================ PLAYER: requests =========================== */

// POST /membership/requests  { teamId, message? }
const sendRequest = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  if (player.status !== 'active') throw new ApiError(403, 'Your player profile is suspended');
  if (player.currentTeam) throw new ApiError(409, 'You are already in a team. Leave it first.');

  const team = await Team.findById(req.body.teamId).select('status players');
  if (!team || team.status !== 'active') throw new ApiError(404, 'Team not found');
  if (team.players.length >= service.MAX_ROSTER) throw new ApiError(409, 'This team is full');

  try {
    const request = await JoinRequest.create({ playerId: player._id, teamId: team._id, message: req.body.message, initiatedBy: 'player' });
    apiResponse(res, 201, 'Join request sent', request);
  } catch (err) {
    if (err.code === 11000) {
      const existing = await JoinRequest.findOne({ playerId: player._id, teamId: team._id, status: 'pending' });
      throw new ApiError(409, existing?.initiatedBy === 'team'
        ? 'This team already invited you. Accept the invitation instead.'
        : 'You already have a pending request for this team');
    }
    throw err;
  }
});

// GET /membership/requests/mine
const myRequests = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const items = await JoinRequest.find({ playerId: player._id, initiatedBy: 'player' })
    .populate('teamId', 'name logoUrl').sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'Your join requests', items);
});

// PATCH /membership/requests/:id/cancel
const cancelRequest = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const request = await JoinRequest.findOneAndUpdate(
    { _id: req.params.id, playerId: player._id, initiatedBy: 'player', status: 'pending' },
    { $set: { status: 'cancelled', decidedAt: new Date() } }, { new: true });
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

/* ============================ PLAYER: invitations ======================== */

// GET /membership/invites/mine?status=pending
const myInvites = catchAsync(async (req, res) => {
  const player = await myPlayer(req.user.id);
  const items = await JoinRequest.find({ playerId: player._id, initiatedBy: 'team', status: req.query.status || 'pending' })
    .populate('teamId', 'name logoUrl players').sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'Your invitations', items.map(({ teamId, ...r }) => ({
    ...r, teamId: teamId && { _id: teamId._id, name: teamId.name, logoUrl: teamId.logoUrl, playerCount: (teamId.players || []).length },
  })));
});

const respondInvite = (decision) =>
  catchAsync(async (req, res) => {
    const player = await myPlayer(req.user.id);
    const invite = await JoinRequest.findOne({ _id: req.params.id, playerId: player._id, initiatedBy: 'team', status: 'pending' });
    if (!invite) throw new ApiError(404, 'Pending invitation not found');

    if (decision === 'decline') {
      invite.status = 'rejected';
      invite.decidedAt = new Date();
      await invite.save();
      return apiResponse(res, 200, 'Invitation declined', invite);
    }

    const team = await Team.findById(invite.teamId);
    if (!team) {
      invite.status = 'cancelled';
      invite.decidedAt = new Date();
      await invite.save();
      throw new ApiError(404, 'This team no longer exists');
    }
    try {
      await service.addToTeam(player._id, team);
    } catch (err) {
      if (err.statusCode === 409 && /already in a team/.test(err.message)) {
        invite.status = 'cancelled';
        invite.decidedAt = new Date();
        await invite.save();
      }
      throw err;
    }
    invite.status = 'approved';
    invite.decidedAt = new Date();
    await invite.save();
    await closeOtherOpenOnes(player._id);
    apiResponse(res, 200, `You joined ${team.name}`, invite);
  });

/* ============================ CAPTAIN: requests ========================== */

// GET /membership/requests/incoming?status=pending   (players who asked to join MY team)
const incomingRequests = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  const items = await JoinRequest.find({ teamId: team._id, initiatedBy: 'player', status: req.query.status || 'pending' })
    .populate({ path: 'playerId', select: 'playerType battingStyle bowlingStyle currentTeam', populate: { path: 'userId', select: 'name avatarUrl' } })
    .sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'Join requests', items);
});

const decide = (decision) =>
  catchAsync(async (req, res) => {
    const team = await myTeam(req.user.id);
    const request = await JoinRequest.findOne({ _id: req.params.id, teamId: team._id, initiatedBy: 'player', status: 'pending' });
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
    await closeOtherOpenOnes(request.playerId);
    apiResponse(res, 200, 'Player added to your team', request);
  });

// DELETE /membership/players/:playerId
const removePlayer = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  if (!team.players.some((p) => String(p) === req.params.playerId)) throw new ApiError(404, 'Player is not in your team');
  await service.removeFromTeam(req.params.playerId, team._id);
  apiResponse(res, 200, 'Player removed from your team');
});

/* ============================ CAPTAIN: invitations ======================= */

// POST /membership/invites  { playerId, message? }   (invite a free agent)
const sendInvite = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  if (team.status !== 'active') throw new ApiError(403, 'Your team is not active');
  if (team.players.length >= service.MAX_ROSTER) throw new ApiError(409, `A team can have at most ${service.MAX_ROSTER} players`);

  const player = await Player.findOne({ _id: req.body.playerId, status: 'active' });
  if (!player) throw new ApiError(404, 'Player not found');
  if (player.currentTeam) throw new ApiError(409, 'This player is already in a team');

  try {
    const invite = await JoinRequest.create({ playerId: player._id, teamId: team._id, message: req.body.message, initiatedBy: 'team' });
    apiResponse(res, 201, 'Invitation sent', invite);
  } catch (err) {
    if (err.code === 11000) {
      const existing = await JoinRequest.findOne({ playerId: player._id, teamId: team._id, status: 'pending' });
      throw new ApiError(409, existing?.initiatedBy === 'player'
        ? 'This player already asked to join. Approve the request in Join Requests.'
        : 'You already invited this player');
    }
    throw err;
  }
});

// GET /membership/invites/sent?status=pending
const sentInvites = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  const items = await JoinRequest.find({ teamId: team._id, initiatedBy: 'team', status: req.query.status || 'pending' })
    .populate({ path: 'playerId', select: 'playerType', populate: { path: 'userId', select: 'name' } })
    .sort({ createdAt: -1 }).lean();
  apiResponse(res, 200, 'Sent invitations', items);
});

// PATCH /membership/invites/:id/cancel
const cancelInvite = catchAsync(async (req, res) => {
  const team = await myTeam(req.user.id);
  const invite = await JoinRequest.findOneAndUpdate(
    { _id: req.params.id, teamId: team._id, initiatedBy: 'team', status: 'pending' },
    { $set: { status: 'cancelled', decidedAt: new Date() } }, { new: true });
  if (!invite) throw new ApiError(404, 'Pending invitation not found');
  apiResponse(res, 200, 'Invitation cancelled', invite);
});

module.exports = {
  sendRequest, myRequests, cancelRequest, leaveTeam,
  myInvites, acceptInvite: respondInvite('accept'), declineInvite: respondInvite('decline'),
  incomingRequests, approve: decide('approved'), reject: decide('rejected'), removePlayer,
  sendInvite, sentInvites, cancelInvite,
};