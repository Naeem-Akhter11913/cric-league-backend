const mongoose = require('mongoose');
const { Team, Player, PlayingXI, TournamentSquad, Tournament, Match } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const { ROLES } = require('../../utils/constants');

/*  TEAM = a named squad that belongs to ONE owner (a captain or an organizer).
 *  An owner can have many teams; the squad of each team is chosen from the owner's group members.
 *  Teams are private: only the owner, the owner's group members and (for entered teams) the
 *  organizer of that tournament can see them.                                                     */

const MAX_TEAMS_PER_OWNER = 30;
const MAX_SQUAD = 25;
const OWNER_ROLES = [ROLES.TEAM, ROLES.ORGANIZER];
const ROSTER_POPULATE = {
  path: 'players',
  select: 'playerType battingStyle bowlingStyle isWicketKeeper userId',
  populate: { path: 'userId', select: 'name avatarUrl' },
};

const ownTeam = async (id, userId) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid team id');
  const team = await Team.findOne({ _id: id, managerId: userId });
  if (!team) throw new ApiError(404, 'Team not found');
  return team;
};

// every selected player must be an ACTIVE member of MY group
async function assertGroupMembers(ids, ownerId) {
  const unique = [...new Set(ids.map(String))];
  if (unique.length > MAX_SQUAD) throw new ApiError(400, `A team can have at most ${MAX_SQUAD} players`);
  const found = await Player.countDocuments({ _id: { $in: unique }, forPlayer: ownerId, status: 'active' });
  if (found !== unique.length) throw new ApiError(400, 'Every player must be an active member of your group');
  return unique;
}

async function canView(user, team) {
  if (String(team.managerId) === String(user.id)) return true;
  if (user.role === ROLES.PLAYER) {
    const p = await Player.findOne({ userId: user.id }).select('forPlayer').lean();
    return !!p && String(p.forPlayer) === String(team.managerId); // only members of the owner's group
  }
  if (user.role === ROLES.ORGANIZER) {
    const tIds = await Tournament.find({ organizerId: user.id }).distinct('_id');
    return !!(await TournamentSquad.exists({ tournamentId: { $in: tIds }, teamId: team._id, approvalStatus: { $in: ['pending', 'approved'] } }));
  }
  return false;
}

// POST /teams   (captain or organizer)
const createTeam = catchAsync(async (req, res) => {
  if ((await Team.countDocuments({ managerId: req.user.id })) >= MAX_TEAMS_PER_OWNER) {
    throw new ApiError(409, `You can create at most ${MAX_TEAMS_PER_OWNER} teams`);
  }
  const { players = [], ...rest } = req.body;
  const squad = players.length ? await assertGroupMembers(players, req.user.id) : [];
  try {
    const team = await Team.create({ ...rest, players: squad, managerId: req.user.id });
    apiResponse(res, 201, 'Team created', team);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'You already have a team with this name');
    throw err;
  }
});

// GET /teams   -> the teams I am allowed to see
//   captain / organizer : my teams (all)       player : the teams of MY group (active ones)
const list = catchAsync(async (req, res) => {
  let filter = { _id: { $in: [] } };
  let me = null;
  if (OWNER_ROLES.includes(req.user.role)) {
    filter = { managerId: req.user.id };
  } else if (req.user.role === ROLES.PLAYER) {
    me = await Player.findOne({ userId: req.user.id }).select('forPlayer').lean();
    if (me?.forPlayer) filter = { managerId: me.forPlayer, status: 'active' };
  }
  const teams = await Team.find(filter).select('name logoUrl status players managerId').sort({ name: 1 }).lean();
  const items = teams.map(({ players, ...t }) => ({
    ...t,
    playerCount: players.length,
    ...(me && { isMember: players.some((p) => String(p) === String(me._id)) }),
  }));
  apiResponse(res, 200, 'Teams', { items, total: items.length });
});

// GET /teams/:id
const getById = catchAsync(async (req, res) => {
  const team = await Team.findById(req.params.id).populate(ROSTER_POPULATE);
  if (!team || !(await canView(req.user, team))) throw new ApiError(404, 'Team not found'); // 404, not 403: do not reveal it exists
  apiResponse(res, 200, 'Team fetched', team);
});

// PATCH /teams/:id   (owner)
const updateTeam = catchAsync(async (req, res) => {
  const team = await ownTeam(req.params.id, req.user.id);
  team.set(req.body);
  try {
    await team.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'You already have a team with this name');
    throw err;
  }
  apiResponse(res, 200, 'Team updated', team);
});

// PUT /teams/:id/players   { players: [playerId, ...] }   replaces the squad (owner)
const setPlayers = catchAsync(async (req, res) => {
  const team = await ownTeam(req.params.id, req.user.id);
  const ids = await assertGroupMembers(req.body.players, req.user.id);

  const removed = team.players.map(String).filter((id) => !ids.includes(id));
  team.players = ids;
  await team.save();

  if (removed.length) {
    // a dropped player must also leave this team's XIs and its open tournament squads
    await Promise.all([
      PlayingXI.deleteMany({ teamId: team._id, $or: [{ players: { $in: removed } }, { substitutes: { $in: removed } }] }),
      TournamentSquad.updateMany(
        { teamId: team._id, approvalStatus: { $in: ['pending', 'approved'] } },
        { $pull: { players: { $in: removed } } }
      ),
    ]);
  }
  apiResponse(res, 200, 'Squad updated', { _id: team._id, players: team.players });
});

// DELETE /teams/:id   (owner)
const deleteTeam = catchAsync(async (req, res) => {
  const team = await ownTeam(req.params.id, req.user.id);
  const [openEntry, openMatch] = await Promise.all([
    TournamentSquad.exists({ teamId: team._id, approvalStatus: { $in: ['pending', 'approved'] } }),
    Match.exists({ $or: [{ teamA: team._id }, { teamB: team._id }], status: { $in: ['scheduled', 'toss_done', 'live', 'innings_break'] } }),
  ]);
  if (openEntry || openMatch) {
    throw new ApiError(409, 'Withdraw this team from its tournaments and finish or cancel its matches first');
  }
  await Promise.all([
    PlayingXI.deleteMany({ teamId: team._id }),
    TournamentSquad.deleteMany({ teamId: team._id }), // only withdrawn / rejected entries are left
    team.deleteOne(),
  ]);
  apiResponse(res, 200, 'Team deleted');
});

// GET /teams/stats   (organizer) -> my teams + teams entered in my tournaments
const stats = catchAsync(async (req, res) => {
  const tIds = await Tournament.find({ organizerId: req.user.id }).distinct('_id');
  const entered = await TournamentSquad.find({ tournamentId: { $in: tIds }, approvalStatus: 'approved' }).distinct('teamId');
  const teams = await Team.find({ $or: [{ managerId: req.user.id }, { _id: { $in: entered } }] }).select('name status players').lean();

  const count = (s) => teams.filter((t) => t.status === s).length;
  const largest = teams.reduce((best, t) => (!best || t.players.length > best.playerCount ? { name: t.name, playerCount: t.players.length } : best), null);
  apiResponse(res, 200, 'Team stats', {
    totalTeams: teams.length,
    activeTeams: count('active'),
    inactiveTeams: count('inactive'),
    blockedTeams: count('blocked'),
    teamsInTournaments: entered.length,
    largestSquad: largest,
  });
});

module.exports = { createTeam, list, getById, updateTeam, setPlayers, deleteTeam, stats };