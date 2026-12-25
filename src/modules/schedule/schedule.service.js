const { Match, Team, Player, TournamentSquad } = require('../../models');

/*  SAME-DATE RULE
 *  A player may be in only ONE team on a given date.
 *  "In a team" for a match = the player is in that team's approved squad for the match's tournament.
 *  Date = calendar day in India time (IST, UTC+5:30).                                              */

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// matches that count (cancelled / abandoned do not use up the player's day)
const COUNTED = ['scheduled', 'toss_done', 'live', 'innings_break', 'completed'];

function istDayRange(date) {
  const t = new Date(date).getTime();
  const start = Math.floor((t + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + DAY_MS) };
}

async function entrySquad(tournamentId, teamId) {
  const entry = await TournamentSquad.findOne({ tournamentId, teamId, approvalStatus: 'approved' }).select('players').lean();
  return (entry?.players || []).map(String);
}

async function namesOf(playerIds) {
  const rows = await Player.find({ _id: { $in: playerIds } }).select('userId').populate('userId', 'name').lean();
  const names = rows.map((r) => r.userId?.name || 'A player');
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3} more` : names.join(', ');
}

// Players of `teamId` who are already in ANOTHER team of the same owner that plays on the same date.
async function sameDateClashes({ teamId, playerIds, scheduledAt, excludeMatchId }) {
  if (!playerIds.length) return [];
  const team = await Team.findById(teamId).select('managerId').lean();
  if (!team) return [];
  const otherTeams = await Team.find({ managerId: team.managerId, _id: { $ne: teamId } }).select('name').lean();
  if (!otherTeams.length) return [];
  const nameOf = Object.fromEntries(otherTeams.map((t) => [String(t._id), t.name]));

  const { start, end } = istDayRange(scheduledAt);
  const ids = otherTeams.map((t) => t._id);
  const matches = await Match.find({
    scheduledAt: { $gte: start, $lt: end },
    status: { $in: COUNTED },
    ...(excludeMatchId && { _id: { $ne: excludeMatchId } }),
    $or: [{ teamA: { $in: ids } }, { teamB: { $in: ids } }],
  }).select('tournamentId teamA teamB').lean();

  const pairs = [];
  for (const m of matches) {
    for (const t of [m.teamA, m.teamB]) {
      if (nameOf[String(t)]) pairs.push({ tournamentId: m.tournamentId, teamId: t });
    }
  }
  if (!pairs.length) return [];

  const squads = await TournamentSquad.find({
    approvalStatus: 'approved',
    $or: pairs.map((p) => ({ tournamentId: p.tournamentId, teamId: p.teamId })),
  }).select('teamId players').lean();

  const mine = new Set(playerIds.map(String));
  const hit = new Map(); // playerId -> name of the other team
  for (const s of squads) {
    for (const pid of s.players.map(String)) {
      if (mine.has(pid) && !hit.has(pid)) hit.set(pid, nameOf[String(s.teamId)]);
    }
  }
  return [...hit.entries()].map(([playerId, teamName]) => ({ playerId, teamName }));
}

// Returns an error message (string) or null. Used when a match is scheduled or edited.
async function checkMatchPlayers({ tournamentId, teamA, teamB, scheduledAt, excludeMatchId }) {
  const [squadA, squadB] = await Promise.all([entrySquad(tournamentId, teamA), entrySquad(tournamentId, teamB)]);

  // 1) the same player can't be in both teams of one match
  const shared = squadA.filter((id) => squadB.includes(id));
  if (shared.length) return `${await namesOf(shared)} ${shared.length > 1 ? 'are' : 'is'} in both teams`;

  // 2) the same player can't be in two teams that play on the same date
  for (const [teamId, playerIds] of [[teamA, squadA], [teamB, squadB]]) {
    const clashes = await sameDateClashes({ teamId, playerIds, scheduledAt, excludeMatchId });
    if (clashes.length) {
      const who = await namesOf(clashes.map((c) => c.playerId));
      return `${who} ${clashes.length > 1 ? 'already play' : 'already plays'} for ${clashes[0].teamName} on that date`;
    }
  }
  return null;
}

module.exports = { istDayRange, checkMatchPlayers };