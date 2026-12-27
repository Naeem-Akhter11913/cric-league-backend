const { Innings, PlayingXI } = require('../../models');

/*  Shared by the organizer dashboard and the scorer dashboard:
 *  turns raw matches into "cards" with teams, officials, scores and a readiness check.   */

const LIVE = ['live', 'innings_break'];
const UPCOMING = ['scheduled', 'toss_done'];
const OVER = ['cancelled', 'abandoned'];

const MATCH_FIELDS = 'tournamentId matchNumber teamA teamB venueId scorerId format overs scheduledAt status toss result umpires tvUmpire matchReferee';
const withRefs = (q) =>
  q.populate('teamA teamB', 'name logoUrl managerId')
    .populate('tournamentId', 'name')
    .populate('venueId', 'name')
    .populate('scorerId', 'name')
    .populate('toss.winner', 'name')
    .populate('result.winner', 'name');

const sid = (v) => (v ? String(v._id || v) : null);

// lists = { live: [...], schedule: [...] }  (lean + populated with withRefs)  ->  same keys, shaped
async function shapeMatchLists(lists, orgId) {
  const all = Object.values(lists).flat().filter((m) => m.teamA && m.teamB);
  const matchIds = [...new Set(all.map((m) => sid(m)))];
  const teamIds = [...new Set(all.flatMap((m) => [sid(m.teamA), sid(m.teamB)]))];

  const [innings, xis] = await Promise.all([
    matchIds.length
      ? Innings.find({ matchId: { $in: matchIds } }).sort({ inningsNumber: 1 }).select('matchId inningsNumber battingTeam totalRuns totalWickets totalOvers status').lean()
      : [],
    teamIds.length
      ? PlayingXI.find({ teamId: { $in: teamIds }, $or: [{ matchId: null }, { matchId: { $in: matchIds } }] }).select('teamId format matchId').lean()
      : [],
  ]);
  const inningsOf = {};
  innings.forEach((i) => (inningsOf[sid(i.matchId)] = inningsOf[sid(i.matchId)] || []).push(i));
  // a team has an XI for a match = a snapshot for that match OR its saved XI for that format
  const xiKeys = new Set(xis.map((x) => `${sid(x.teamId)}:${x.format}:${x.matchId ? sid(x.matchId) : 'saved'}`));
  const hasXI = (m, team) => xiKeys.has(`${sid(team)}:${m.format}:saved`) || xiKeys.has(`${sid(team)}:${m.format}:${sid(m)}`);

  const team = (t) => ({ _id: sid(t), name: t.name, logoUrl: t.logoUrl, mine: orgId ? String(t.managerId) === String(orgId) : false });

  const shape = (m) => {
    const umpires = m.umpires || [];
    const xi = { teamA: hasXI(m, m.teamA), teamB: hasXI(m, m.teamB) };
    const missing = [];
    if (!m.scorerId) missing.push('scorer');
    if (umpires.length < 2) missing.push('umpires');
    if (!xi.teamA) missing.push('xiA');
    if (!xi.teamB) missing.push('xiB');
    return {
      _id: sid(m),
      matchNumber: m.matchNumber,
      status: m.status,
      format: m.format,
      overs: m.overs,
      scheduledAt: m.scheduledAt,
      tournament: m.tournamentId ? { _id: sid(m.tournamentId), name: m.tournamentId.name } : null,
      venue: m.venueId?.name || null,
      teamA: team(m.teamA),
      teamB: team(m.teamB),
      officials: {
        scorer: m.scorerId ? { _id: sid(m.scorerId), name: m.scorerId.name } : null,
        umpires,
        tvUmpire: m.tvUmpire || '',
        matchReferee: m.matchReferee || '',
      },
      toss: m.toss?.winner ? { winner: m.toss.winner.name, decision: m.toss.decision } : null,
      innings: (inningsOf[sid(m)] || []).map((i) => ({
        number: i.inningsNumber,
        battingTeam: sid(i.battingTeam) === sid(m.teamA) ? m.teamA.name : m.teamB.name,
        runs: i.totalRuns, wickets: i.totalWickets, overs: i.totalOvers, status: i.status,
      })),
      result: m.status === 'completed' ? { summary: m.result?.summary, margin: m.result?.margin, winner: m.result?.winner?.name } : null,
      // only meaningful before the match starts
      readiness: UPCOMING.includes(m.status)
        ? { scorer: !!m.scorerId, umpires: umpires.length >= 2, xiA: xi.teamA, xiB: xi.teamB, ready: !missing.length, missing }
        : null,
    };
  };

  return Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.filter((m) => m.teamA && m.teamB).map(shape)]));
}

module.exports = { LIVE, UPCOMING, OVER, MATCH_FIELDS, withRefs, shapeMatchLists, sid };