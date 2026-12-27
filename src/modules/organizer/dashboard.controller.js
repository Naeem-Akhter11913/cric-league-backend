const mongoose = require('mongoose');
const { User, Tournament, TournamentSquad, Team, Player, Match, Scorer, GroupRequest } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const { orgIdOf } = require('../../utils/orgId');
const { istDayRange } = require('../schedule/schedule.service');
const { LIVE, UPCOMING, OVER, MATCH_FIELDS, withRefs, shapeMatchLists, sid } = require('./matchCards');

/*  GET /organizer/dashboard?tournamentId=
 *  The organizer home page, TOURNAMENT BY TOURNAMENT:
 *    - one card per tournament (teams, entries waiting, match counts, matches missing officials)
 *    - the full match SCHEDULE of the selected tournament, each match with its scorer, umpires and readiness
 *    - matches that are live right now (all tournaments)
 *  The organizer schedules and assigns people. The assigned SCORER starts and runs the scoring.      */

const ACTIVE_TOURNAMENT = ['registration_open', 'upcoming', 'ongoing'];
const DAY_MS = 24 * 3600 * 1000;
const distinctNames = (arr) => [...new Set((arr || []).filter(Boolean))].sort((a, b) => a.localeCompare(b));

const dashboard = catchAsync(async (req, res) => {
  const orgId = orgIdOf(req);
  const now = new Date();
  const { start: dayStart, end: dayEnd } = istDayRange(now);

  const [me, tournaments, ownTeamIds, memberCount, joinRequests, scorerRows, umpireNames, tvNames, refereeNames] = await Promise.all([
    User.findById(orgId).select('name').lean(),
    Tournament.find({ organizerId: orgId }).select('name status startDate createdAt maxTeams').sort({ createdAt: -1 }).lean(),
    Team.find({ managerId: orgId }).distinct('_id'),
    Player.countDocuments({ forPlayer: orgId }),
    GroupRequest.countDocuments({ ownerId: orgId, initiatedBy: 'player', status: 'pending' }),
    Scorer.find({ organizerId: orgId, status: 'active' }).populate('userId', 'name').lean(),
    Match.distinct('umpires', { createdBy: orgId }),
    Match.distinct('tvUmpire', { createdBy: orgId }),
    Match.distinct('matchReferee', { createdBy: orgId }),
  ]);
  const tIds = tournaments.map((t) => t._id);

  // which tournament is open on the page: the one asked for, else the one that is running, else the newest
  const asked = mongoose.isValidObjectId(req.query.tournamentId) ? String(req.query.tournamentId) : null;
  const pickFrom = (pred) => tournaments.find(pred);
  const selected =
    (asked && pickFrom((t) => sid(t) === asked)) ||
    pickFrom((t) => t.status === 'ongoing') ||
    pickFrom((t) => ACTIVE_TOURNAMENT.includes(t.status)) ||
    tournaments[0] ||
    null;
  const selectedId = selected ? selected._id : null;

  const [entryCounts, enteredTeamIds, matchGroups, todayCount, next7, live, schedule] = await Promise.all([
    TournamentSquad.aggregate([
      { $match: { tournamentId: { $in: tIds }, approvalStatus: { $in: ['pending', 'approved'] } } },
      { $group: { _id: { t: '$tournamentId', s: '$approvalStatus' }, n: { $sum: 1 } } },
    ]),
    TournamentSquad.find({ tournamentId: { $in: tIds }, approvalStatus: 'approved' }).distinct('teamId'),
    // per tournament and status: how many matches, and how many are still missing a scorer or two umpires
    Match.aggregate([
      { $match: { createdBy: orgId } },
      {
        $group: {
          _id: { t: '$tournamentId', s: '$status' },
          n: { $sum: 1 },
          missing: {
            $sum: {
              $cond: [{ $or: [{ $eq: [{ $ifNull: ['$scorerId', null] }, null] }, { $lt: [{ $size: { $ifNull: ['$umpires', []] } }, 2] }] }, 1, 0],
            },
          },
        },
      },
    ]),
    Match.countDocuments({ createdBy: orgId, status: { $nin: OVER }, scheduledAt: { $gte: dayStart, $lt: dayEnd } }),
    Match.countDocuments({ createdBy: orgId, status: { $in: UPCOMING }, scheduledAt: { $gte: now, $lte: new Date(now.getTime() + 7 * DAY_MS) } }),
    withRefs(Match.find({ createdBy: orgId, status: { $in: LIVE } }).select(MATCH_FIELDS).sort({ scheduledAt: -1 }).limit(20)).lean(),
    selectedId
      ? withRefs(Match.find({ createdBy: orgId, tournamentId: selectedId }).select(MATCH_FIELDS).sort({ scheduledAt: 1 }).limit(150)).lean()
      : [],
  ]);

  const shaped = await shapeMatchLists({ live, schedule }, orgId);

  // ---- numbers ----
  const entry = (tid, s) => entryCounts.find((e) => sid(e._id.t) === sid(tid) && e._id.s === s)?.n || 0;
  const matchesOf = (tid, statuses) => matchGroups.filter((g) => sid(g._id.t) === sid(tid) && statuses.includes(g._id.s));
  const count = (tid, statuses) => matchesOf(tid, statuses).reduce((n, g) => n + g.n, 0);
  const totalBy = (statuses) => matchGroups.filter((g) => statuses.includes(g._id.s)).reduce((n, g) => n + g.n, 0);

  const tournamentCards = tournaments.slice(0, 30).map((t) => ({
    _id: sid(t), name: t.name, status: t.status, startDate: t.startDate,
    teams: entry(t._id, 'approved'), maxTeams: t.maxTeams, pendingEntries: entry(t._id, 'pending'),
    matches: {
      total: matchGroups.filter((g) => sid(g._id.t) === sid(t)).reduce((n, g) => n + g.n, 0),
      live: count(t._id, LIVE),
      upcoming: count(t._id, UPCOMING),
      completed: count(t._id, ['completed']),
    },
    missingOfficials: matchesOf(t._id, UPCOMING).reduce((n, g) => n + g.missing, 0), // upcoming matches without a scorer or 2 umpires
  }));
  const pendingItems = tournamentCards.filter((t) => t.pendingEntries > 0).map((t) => ({ tournamentId: t._id, name: t.name, count: t.pendingEntries }));

  apiResponse(res, 200, 'Dashboard', {
    organizer: { name: me?.name || '' },
    selectedTournamentId: selectedId ? sid(selectedId) : null,
    counts: {
      tournaments: { total: tournaments.length, active: tournaments.filter((t) => ACTIVE_TOURNAMENT.includes(t.status)).length },
      teams: new Set([...ownTeamIds, ...enteredTeamIds].map(String)).size,
      players: memberCount,
      scorers: scorerRows.length,
      matches: { live: totalBy(LIVE), upcoming: totalBy(UPCOMING), completed: totalBy(['completed']), cancelled: totalBy(OVER), today: todayCount, next7Days: next7 },
    },
    attention: {
      pendingEntries: { total: pendingItems.reduce((n, x) => n + x.count, 0), items: pendingItems.slice(0, 5) },
      joinRequests,
      matchesMissingOfficials: tournamentCards.reduce((n, t) => n + t.missingOfficials, 0),
      draftTournaments: tournaments.filter((t) => t.status === 'draft').slice(0, 3).map((t) => ({ _id: sid(t), name: t.name })),
      noScorers: scorerRows.length === 0,
    },
    live: shaped.live,
    schedule: shaped.schedule,
    tournaments: tournamentCards,
    lookups: {
      scorers: scorerRows.filter((r) => r.userId).map((r) => ({ _id: sid(r.userId), name: r.userId.name })),
      umpires: distinctNames(umpireNames),
      tvUmpires: distinctNames(tvNames),
      referees: distinctNames(refereeNames),
    },
  });
});

module.exports = { dashboard };