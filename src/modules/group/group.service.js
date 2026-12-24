const { Player, Team, PlayingXI, TournamentSquad } = require('../../models');
const ApiError = require('../../utils/apiError');

// Put an outsider into the group of `ownerId`. The first step is an atomic "claim", so two owners
// accepting the same player at the same moment can never both win.
async function addToGroup(playerId, ownerId) {
  const claimed = await Player.findOneAndUpdate(
    { _id: playerId, forPlayer: null, status: 'active' },
    { $set: { forPlayer: ownerId } },
    { new: true }
  );
  if (!claimed) throw new ApiError(409, 'Player already belongs to a group (or is suspended)');
  return claimed;
}

// Take a player out of the group and out of everything that group owns.
async function removeFromGroup(playerId, ownerId) {
  const res = await Player.updateOne({ _id: playerId, forPlayer: ownerId }, { $set: { forPlayer: null } });
  if (!res.matchedCount) throw new ApiError(404, 'Player is not in this group');

  // everything the owner owns: today one team per captain (managerId). Step 2 adds many teams per owner.
  const teamIds = await Team.find({ managerId: ownerId }).distinct('_id');
  if (!teamIds.length) return;

  await Promise.all([
    Team.updateMany({ _id: { $in: teamIds } }, { $pull: { players: playerId } }),
    PlayingXI.deleteMany({ teamId: { $in: teamIds }, $or: [{ players: playerId }, { substitutes: playerId }] }),
    TournamentSquad.updateMany(
      { teamId: { $in: teamIds }, approvalStatus: { $in: ['pending', 'approved'] } },
      { $pull: { players: playerId } }
    ),
    Player.updateOne({ _id: playerId, currentTeam: { $in: teamIds } }, { $set: { currentTeam: null } }), // old field
  ]);
}

module.exports = { addToGroup, removeFromGroup };