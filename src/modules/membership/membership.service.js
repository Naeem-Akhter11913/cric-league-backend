const { Player, Team, PlayingXI, TournamentSquad, Tournament } = require('../../models');
const ApiError = require('../../utils/apiError');

const MAX_ROSTER = 25;
const LOCKED_TOURNAMENT_STATUS = ['registration_open', 'upcoming', 'ongoing'];

// A player in an APPROVED squad of a live tournament cannot be dropped or leave.
async function assertNotLockedInTournament(teamId, playerId) {
  const squads = await TournamentSquad.find({ teamId, approvalStatus: 'approved', players: playerId })
    .select('tournamentId')
    .lean();
  if (!squads.length) return;
  const live = await Tournament.exists({
    _id: { $in: squads.map((s) => s.tournamentId) },
    status: { $in: LOCKED_TOURNAMENT_STATUS },
  });
  if (live) throw new ApiError(409, 'Player is part of an approved tournament squad and cannot leave now');
}

// Put a free-agent player into a team. Safe against two captains accepting the same player at once:
// the first step is an atomic "claim" that only succeeds while currentTeam is null.
async function addToTeam(playerId, team) {
  if (team.status !== 'active') throw new ApiError(409, 'This team is not active');
  if ((team.players || []).length >= MAX_ROSTER) throw new ApiError(409, `A team can have at most ${MAX_ROSTER} players`);

  const claimed = await Player.findOneAndUpdate(
    { _id: playerId, currentTeam: null, status: 'active' },
    { $set: { currentTeam: team._id } },
    { new: true }
  );
  if (!claimed) throw new ApiError(409, 'Player is already in a team (or is suspended)');

  try {
    await Team.updateOne({ _id: team._id }, { $addToSet: { players: playerId } });
  } catch (err) {
    await Player.updateOne({ _id: playerId }, { $set: { currentTeam: null } }); // undo the claim
    throw err;
  }
  return claimed;
}

async function removeFromTeam(playerId, teamId) {
  await assertNotLockedInTournament(teamId, playerId);

  await Team.updateOne({ _id: teamId }, { $pull: { players: playerId } });
  await Player.updateOne({ _id: playerId, currentTeam: teamId }, { $set: { currentTeam: null } });
  // clean everything that still points at the removed player
  await PlayingXI.deleteMany({ teamId, $or: [{ players: playerId }, { substitutes: playerId }] });
  await TournamentSquad.updateMany({ teamId, approvalStatus: 'pending' }, { $pull: { players: playerId } });
}

module.exports = { addToTeam, removeFromTeam, MAX_ROSTER };
