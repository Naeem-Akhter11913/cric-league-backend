// const mongoose = require('mongoose');
// const { Match, Tournament, TournamentSquad, Team, Player, Venue, User, Scorer, Innings, PlayingXI } = require('../../models');
// const apiResponse = require('../../utils/apiResponse');
// const catchAsync = require('../../utils/catchAsync');
// const { orgIdOf } = require('../../utils/orgId');
// const { snapshotXIs } = require('../scoring/scoring.service');
// const { registerMatchTeams } = require('../scoring/stats.service');
// const { checkMatchPlayers } = require('../schedule/schedule.service');

// const objectId = (id) => new mongoose.Types.ObjectId(id);
// const GROUPS = {
//   live: ['live', 'innings_break'],
//   upcoming: ['scheduled', 'toss_done'],
//   completed: ['completed'],
//   cancelled: ['cancelled', 'abandoned'],
// };
// const DEFAULT_OVERS = { T20: 20, T10: 10, ODI: 50, Test: null };
// const WINDOW_HOURS = { T10: 3, T20: 4, ODI: 9, Test: 24 };   // how long a match "blocks" a team or venue
// const FORMATS = Object.keys(DEFAULT_OVERS);

// // If tournaments / teams / venues are owned per organizer, put the owner filter here,
// // e.g. { tournament: { organizerId: orgId } }. Empty = no extra filter.
// // const ownerScope = (orgId) => ({ tournament: {}, team: {}, venue: {} });
// const ownerScope = (orgId) => ({
//   tournament: { organizerId: orgId },
//   // teams are no longer owned by the organizer: a team may be used in a match only when
//   // its entry into THAT tournament is approved (checked through TournamentSquad below)
//   venue: { createdBy: orgId },
// });

// const POPULATE = [
//   { path: 'teamA', select: 'name logoUrl' },
//   { path: 'teamB', select: 'name logoUrl' },
//   { path: 'tournamentId', select: 'name' },
//   { path: 'venueId', select: 'name address' },
//   { path: 'scorerId', select: 'name email' },
//   { path: 'toss.winner', select: 'name' },
//   { path: 'result.winner', select: 'name logoUrl' },
//   { path: 'playerOfMatch.player', select: 'userId', populate: { path: 'userId', select: 'name avatarUrl' } },
// ];

// /* ------------------------------ validation ------------------------------ */

// async function validateInput(body, orgId, existing = null) {
//   const pick = (k) => (body[k] !== undefined ? body[k] : existing ? existing[k] : undefined);
//   const asId = (v) => (v ? String(v) : '');

//   // the tournament is fixed once a match exists (match numbers belong to it)
//   const tournamentId = existing ? asId(existing.tournamentId) : asId(body.tournamentId);
//   const teamA = asId(pick('teamA'));
//   const teamB = asId(pick('teamB'));
//   const venueId = asId(pick('venueId')) || null;
//   const scorerId = asId(pick('scorerId')) || null;
//   const format = pick('format') || 'T20';


//   // scorerId && scorerId !== asId(existing?.scorerId)
//   // ? Scorer.exists({ userId: scorerId, organizerId: orgId, status: 'active' })
//   // : true,

//   if (!tournamentId) return { error: 'Tournament is required' };
//   if (!teamA || !teamB) return { error: 'Both teams are required' };
//   if (!scorerId) return { error: 'Assign a scorer to this match. The scorer starts and runs the scoring.' };
//   const ids = [tournamentId, teamA, teamB, venueId, scorerId].filter(Boolean);
//   if (!ids.every((id) => mongoose.isValidObjectId(id))) return { error: 'Invalid id in request' };
//   if (teamA === teamB) return { error: 'Team A and Team B must be different' };
//   if (!FORMATS.includes(format)) return { error: 'Invalid format' };

//   const scheduledAt = new Date(pick('scheduledAt'));
//   if (isNaN(scheduledAt)) return { error: 'A valid match date and time is required' };
//   const dateChanged = !existing || scheduledAt.getTime() !== new Date(existing.scheduledAt).getTime();
//   if (dateChanged && scheduledAt <= new Date()) return { error: 'Match time must be in the future' };

//   let overs = null;
//   if (format !== 'Test') {
//     const raw =
//       body.overs !== undefined && body.overs !== ''
//         ? Number(body.overs)
//         : existing?.overs ?? DEFAULT_OVERS[format];
//     if (!Number.isInteger(raw) || raw < 1 || raw > 50) {
//       return { error: 'Overs must be a whole number between 1 and 50' };
//     }
//     overs = raw;
//   }

//   const scope = ownerScope(orgId);
//   const [tournament, teamCount, venue, scorer] = await Promise.all([
//     Tournament.exists({ _id: tournamentId, ...scope.tournament }),
//     TournamentSquad.countDocuments({ tournamentId, teamId: { $in: [teamA, teamB] }, approvalStatus: 'approved' }),
//     venueId ? Venue.exists({ _id: venueId, ...scope.venue }) : true,
//     // scorerId ? User.exists({ _id: scorerId, role: 'scorer' }) : true,
//     scorerId && scorerId !== asId(existing?.scorerId)
//       ? Scorer.exists({ userId: scorerId, organizerId: orgId, status: 'active' })
//       : true,
//   ]);
//   if (!tournament) return { error: 'Tournament not found' };
//   if (teamCount !== 2) return { error: 'Both teams must be approved in this tournament' };
//   // a player can be in only one team per date (and never in both teams of the same match)
//   const playerClash = await checkMatchPlayers({ tournamentId, teamA, teamB, scheduledAt, excludeMatchId: existing?._id });
//   if (playerClash) return { error: playerClash, status: 409 };

//   if (!venue) return { error: 'Venue not found' };
//   if (!scorer) return { error: 'Scorer not found' };

//   // no double-booking of a team or venue around the same time
//   const windowMs = WINDOW_HOURS[format] * 3600 * 1000;
//   const near = {
//     scheduledAt: {
//       $gt: new Date(scheduledAt.getTime() - windowMs),
//       $lt: new Date(scheduledAt.getTime() + windowMs),
//     },
//     status: { $in: [...GROUPS.upcoming, ...GROUPS.live] },
//     ...(existing && { _id: { $ne: existing._id } }),
//   };
//   const [teamClash, venueClash] = await Promise.all([
//     Match.exists({ ...near, $or: [{ teamA: { $in: [teamA, teamB] } }, { teamB: { $in: [teamA, teamB] } }] }),
//     venueId ? Match.exists({ ...near, venueId }) : null,
//   ]);
//   if (teamClash) return { error: 'One of these teams already has a match around that time', status: 409 };
//   if (venueClash) return { error: 'This venue is already booked around that time', status: 409 };
//   const parseNames = (v) =>
//     (Array.isArray(v) ? v : String(v || '').split(','))
//       .map((s) => String(s).trim()).filter(Boolean).slice(0, 3);

//   // return { data: { tournamentId, teamA, teamB, venueId, scorerId, format, overs, scheduledAt } };

//   return {
//     data: {
//       tournamentId, teamA, teamB, venueId, scorerId, format, overs, scheduledAt,
//       umpires: parseNames(pick('umpires')), tvUmpire: String(pick('tvUmpire') || '').trim()
//     }
//   };
// }

// const findMine = async (req) => {
//   if (!mongoose.isValidObjectId(req.params.id)) return null;
//   return Match.findOne({ _id: req.params.id, createdBy: orgIdOf(req) });
// };

// /* ------------------------------- handlers ------------------------------- */

// // GET /matches/options: everything the Schedule form needs in one call
// const options = catchAsync(async (req, res) => {
//   const orgId = orgIdOf(req);
//   const scope = ownerScope(orgIdOf(req));

//   const [tournaments, venues, scorerProfiles] = await Promise.all([
//     Tournament.find(scope.tournament).select('name format overs').sort({ createdAt: -1 }).limit(200).lean(),
//     Venue.find(scope.venue).select('name address').sort({ name: 1 }).limit(200).lean(),
//     // was: User.find({ role: 'scorer', status: 'approved' }) - which listed every scorer in the system
//     Scorer.find({ organizerId: orgId, status: 'active' }).populate('userId', 'name email').lean(),
//   ]);

//   // only teams that are APPROVED in one of this organizer's tournaments can be scheduled
//   const entries = await TournamentSquad.find({ tournamentId: { $in: tournaments.map((t) => t._id) }, approvalStatus: 'approved' })
//     .populate({ path: 'teamId', select: 'name logoUrl status', match: { status: 'active' } })
//     .lean();
//   const teamsByTournament = {};
//   const seen = new Map();
//   entries.filter((e) => e.teamId).forEach((e) => {
//     const k = String(e.tournamentId);
//     (teamsByTournament[k] = teamsByTournament[k] || []).push({ _id: e.teamId._id, name: e.teamId.name, logoUrl: e.teamId.logoUrl });
//     seen.set(String(e.teamId._id), { _id: e.teamId._id, name: e.teamId.name, logoUrl: e.teamId.logoUrl });
//   });
//   const teams = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));

//   const scorers = scorerProfiles
//     .filter((p) => p.userId)
//     .map((p) => ({ _id: p.userId._id, name: p.userId.name, email: p.userId.email }));

//   apiResponse(res, 200, 'Options fetched', { tournaments, teams, teamsByTournament, venues, scorers });
// });

// // GET /matches/stats
// const stats = catchAsync(async (req, res) => {
//   const base = { createdBy: orgIdOf(req) };
//   const now = new Date();
//   const in7 = new Date(now.getTime() + 7 * 24 * 3600 * 1000);

//   const [byStatus, next7] = await Promise.all([
//     Match.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
//     Match.countDocuments({ ...base, status: { $in: GROUPS.upcoming }, scheduledAt: { $gte: now, $lte: in7 } }),
//   ]);
//   const c = Object.fromEntries(byStatus.map((x) => [x._id, x.count]));
//   const sum = (arr) => arr.reduce((n, s) => n + (c[s] || 0), 0);

//   apiResponse(res, 200, 'Match stats', {
//     total: byStatus.reduce((n, x) => n + x.count, 0),
//     live: sum(GROUPS.live),
//     upcoming: sum(GROUPS.upcoming),
//     upcomingNext7Days: next7,
//     completed: sum(GROUPS.completed),
//     cancelled: sum(GROUPS.cancelled),
//   });
// });

// // GET /matches?status=all|live|upcoming|completed|cancelled&page&limit&tournamentId
// const list = catchAsync(async (req, res) => {
//   const page = Math.max(1, Number(req.query.page) || 1);
//   const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
//   const { status = 'all', tournamentId } = req.query;

//   const filter = { createdBy: orgIdOf(req) };
//   if (GROUPS[status]) filter.status = { $in: GROUPS[status] };
//   if (tournamentId && mongoose.isValidObjectId(tournamentId)) filter.tournamentId = tournamentId;

//   const soonestFirst = status === 'upcoming' || status === 'live';

//   const [items, total] = await Promise.all([
//     Match.find(filter)
//       .populate(POPULATE)
//       .sort({ scheduledAt: soonestFirst ? 1 : -1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .lean(),
//     Match.countDocuments(filter),
//   ]);

//   const idss = items.map((m) => m._id);
//   const inningsDocs = idss.length
//     ? await Innings.find({ matchId: { $in: idss } })
//       .sort({ inningsNumber: 1 })
//       .select('matchId inningsNumber battingTeam totalRuns totalWickets totalOvers legalBalls target status')
//       .lean()
//     : [];
//   const byMatch = {};
//   inningsDocs.forEach((i) => {
//     const k = String(i.matchId);
//     if (!byMatch[k]) byMatch[k] = [];
//     byMatch[k].push(i);
//   });

//   items.forEach((m) => { m.innings = byMatch[String(m._id)] || []; });
//   apiResponse(res, 200, 'Matches fetched', { items, total, page, limit });
// });

// // POST /matches
// // const create = catchAsync(async (req, res) => {
// //   const orgId = orgIdOf(req);
// //   const { error, data, status } = await validateInput(req.body, orgId);
// //   if (error) return apiResponse(res, status || 400, error);
// //   const [teamA, teamB] = await Promise.all([
// //     PlayingXI.findOne({ teamId: objectId(data.teamA) }),
// //     PlayingXI.findOne({ teamId: objectId(data.teamB) })
// //   ]);
// //   if (!teamA) return apiResponse(res, 400, 'TeamA does not created their playingXL yet!');
// //   if (!teamB) return apiResponse(res, 400, 'TeamB does not created their playingXL yet!');

// //   const last = await Match.findOne({ tournamentId: data.tournamentId })
// //     .sort({ matchNumber: -1 }).select('matchNumber').lean();
// //   const match = await Match.create({ ...data, matchNumber: (last?.matchNumber || 0) + 1, createdBy: orgId });
// //   await Promise.all([
// //     PlayingXI.updateOne(
// //       { _id: teamA._id },
// //       { $set: { matchId: match._id } }
// //     ),
// //     PlayingXI.updateOne(
// //       { _id: teamB._id },
// //       { $set: { matchId: match._id } }
// //     )
// //   ]);
// //   const populated = await Match.findById(match._id).populate(POPULATE).lean();
// //   apiResponse(res, 201, 'Match scheduled', populated);
// // });

// const create = catchAsync(async (req, res) => {
//   const orgId = orgIdOf(req);
//   const { error, data, status } = await validateInput(req.body, orgId);
//   if (error) return apiResponse(res, status || 400, error);

//   const last = await Match.findOne({ tournamentId: data.tournamentId })
//     .sort({ matchNumber: -1 }).select('matchNumber').lean();
//   const match = await Match.create({ ...data, matchNumber: (last?.matchNumber || 0) + 1, createdBy: orgId });

//   try {
//     await snapshotXIs(match);   // checks both teams have an XI, then copies each one for this match
//     await registerMatchTeams(match);
//     const populated = await Match.findById(match._id).populate(POPULATE).lean();
//     return apiResponse(res, 201, 'Match scheduled', populated);
//   } catch (err) {
//     // anything failed: remove the match and its copies
//     await Promise.all([
//       Match.deleteOne({ _id: match._id }),
//       PlayingXI.deleteMany({ matchId: match._id }),
//     ]);
//     throw err;
//   }
// });

// // PATCH /matches/:id: only before the match has started
// const update = catchAsync(async (req, res) => {
//   const match = await findMine(req);
//   if (!match) return apiResponse(res, 404, 'Match not found');
//   if (match.status !== 'scheduled') {
//     return apiResponse(res, 400, 'Only matches that have not started can be edited');
//   }

//   const { error, data, status } = await validateInput(req.body, orgIdOf(req), match);
//   if (error) return apiResponse(res, status || 400, error);

//   Object.assign(match, data);
//   await match.save();
//   const populated = await Match.findById(match._id).populate(POPULATE).lean();
//   apiResponse(res, 200, 'Match updated', populated);
// });

// // PATCH /matches/:id/cancel
// const cancel = catchAsync(async (req, res) => {
//   const match = await findMine(req);
//   if (!match) return apiResponse(res, 404, 'Match not found');
//   if (!GROUPS.upcoming.includes(match.status)) {
//     return apiResponse(res, 400, 'Only upcoming matches can be cancelled');
//   }
//   match.status = 'cancelled';
//   match.cancelReason = String(req.body.reason || '').trim().slice(0, 300);
//   await match.save();
//   apiResponse(res, 200, 'Match cancelled');
// });

// const visible = catchAsync(async (req, res) => {
//   const group = GROUPS[req.query.group] ? req.query.group : 'upcoming';
//   const page = Math.max(1, Number(req.query.page) || 1);
//   const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

//   let filter;
//   let me = null;
//   if (req.user.role === 'organizer') {
//     filter = { createdBy: req.user.id };
//   } else {
//     let ownerId = req.user.id; // captain: his own teams
//     if (req.user.role === 'player') {
//       me = await Player.findOne({ userId: req.user.id }).select('forPlayer').lean();
//       ownerId = me?.forPlayer || null; // outsider: no group, no teams
//     }
//     const teamIds = ownerId ? await Team.find({ managerId: ownerId }).distinct('_id') : [];
//     filter = { $or: [{ teamA: { $in: teamIds } }, { teamB: { $in: teamIds } }] }; // empty list matches nothing
//   }
//   filter.status = { $in: GROUPS[group] };

//   const [rows, total] = await Promise.all([
//     Match.find(filter)
//       .select('tournamentId teamA teamB venueId format overs scheduledAt status result matchNumber')
//       .populate('teamA teamB', 'name logoUrl')
//       .populate('tournamentId', 'name')
//       .populate('venueId', 'name')
//       .populate('result.winner', 'name')
//       .sort({ scheduledAt: group === 'upcoming' ? 1 : -1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .lean(),
//     Match.countDocuments(filter),
//   ]);

//   // for a player: is he in the squad of one of the two teams?
//   let squadKeys = new Set();
//   if (me) {
//     const playerId = (await Player.findOne({ userId: req.user.id }).select('_id').lean())?._id;
//     const entries = await TournamentSquad.find({
//       approvalStatus: 'approved',
//       players: playerId,
//       tournamentId: { $in: rows.map((m) => m.tournamentId?._id) },
//     }).select('tournamentId teamId').lean();
//     squadKeys = new Set(entries.map((e) => `${e.tournamentId}:${e.teamId}`));
//   }

//   const items = rows.map((m) => ({
//     _id: m._id,
//     status: m.status,
//     format: m.format,
//     overs: m.overs,
//     matchNumber: m.matchNumber,
//     scheduledAt: m.scheduledAt,
//     tournament: m.tournamentId?.name,
//     venue: m.venueId?.name,
//     teamA: m.teamA && { _id: m.teamA._id, name: m.teamA.name, logoUrl: m.teamA.logoUrl },
//     teamB: m.teamB && { _id: m.teamB._id, name: m.teamB.name, logoUrl: m.teamB.logoUrl },
//     result: m.status === 'completed' ? { summary: m.result?.summary, margin: m.result?.margin, winner: m.result?.winner?.name } : null,
//     ...(me && { inSquad: squadKeys.has(`${m.tournamentId?._id}:${m.teamA?._id}`) || squadKeys.has(`${m.tournamentId?._id}:${m.teamB?._id}`) }),
//   }));
//   apiResponse(res, 200, 'Matches', { items, total, page, limit });
// });

// /* PATCH /matches/:id/officials   { scorerId?: id, umpires?: [name, name], tvUmpire?: name, matchReferee?: name }
//    Works until the match is over, so the officials of a LIVE match can still be changed.
//    Nobody can hold two roles in one match, or work two overlapping matches of this organizer. */
// const setOfficials = catchAsync(async (req, res) => {
//   const orgId = orgIdOf(req);
//   const match = await findMine(req);
//   if (!match) return apiResponse(res, 404, 'Match not found');
//   if (![...GROUPS.upcoming, ...GROUPS.live].includes(match.status)) {
//     return apiResponse(res, 400, 'Officials can only be changed before the match ends');
//   }

//   const body = req.body || {};
//   const has = (k) => body[k] !== undefined;
//   const clean = (v) => String(v || '').trim().slice(0, 60);
//   const next = {};

//   if (has('scorerId')) {
//     const id = body.scorerId ? String(body.scorerId) : null;
//     if (!id) return apiResponse(res, 400, 'A match must have a scorer. Pick another scorer instead of removing him.');
//     if (!mongoose.isValidObjectId(id)) return apiResponse(res, 400, 'Invalid scorer');
//     if (!(await Scorer.exists({ userId: id, organizerId: orgId, status: 'active' }))) {
//       return apiResponse(res, 404, 'Scorer not found');
//     }
//     next.scorerId = id;
//   }
//   if (has('umpires')) {
//     const list = (Array.isArray(body.umpires) ? body.umpires : String(body.umpires || '').split(',')).map(clean).filter(Boolean);
//     if (list.length > 3) return apiResponse(res, 400, 'A match can have at most 3 umpires');
//     next.umpires = list;
//   }
//   if (has('tvUmpire')) next.tvUmpire = clean(body.tvUmpire);
//   if (has('matchReferee')) next.matchReferee = clean(body.matchReferee);

//   // the same person cannot be listed twice in this match
//   const people = [
//     ...(next.umpires !== undefined ? next.umpires : match.umpires || []),
//     next.tvUmpire !== undefined ? next.tvUmpire : match.tvUmpire,
//     next.matchReferee !== undefined ? next.matchReferee : match.matchReferee,
//   ].filter(Boolean);
//   const lower = people.map((n) => n.toLowerCase());
//   if (new Set(lower).size !== lower.length) return apiResponse(res, 400, 'The same person is listed twice in this match');

//   // nobody can work two matches at the same time
//   const scorer = next.scorerId !== undefined ? next.scorerId : match.scorerId ? String(match.scorerId) : null;
//   const windowMs = WINDOW_HOURS[match.format] * 3600 * 1000;
//   const when = new Date(match.scheduledAt).getTime();
//   const others = await Match.find({
//     createdBy: orgId,
//     _id: { $ne: match._id },
//     status: { $in: [...GROUPS.upcoming, ...GROUPS.live] },
//     scheduledAt: { $gt: new Date(when - windowMs), $lt: new Date(when + windowMs) },
//   }).select('scorerId umpires tvUmpire matchReferee teamA teamB').populate('teamA teamB', 'name').lean();

//   for (const o of others) {
//     const label = `${o.teamA?.name} vs ${o.teamB?.name}`;
//     if (scorer && String(o.scorerId) === scorer) {
//       return apiResponse(res, 409, `This scorer is already assigned to ${label} around that time`);
//     }
//     const busy = new Set([...(o.umpires || []), o.tvUmpire, o.matchReferee].filter(Boolean).map((n) => n.toLowerCase()));
//     const clash = people.find((n) => busy.has(n.toLowerCase()));
//     if (clash) return apiResponse(res, 409, `${clash} is already assigned to ${label} around that time`);
//   }

//   Object.assign(match, next);
//   await match.save();
//   const populated = await Match.findById(match._id).populate(POPULATE).lean();
//   apiResponse(res, 200, 'Officials updated', populated);
// });

// // module.exports = { options, stats, list, create, update, cancel };
// module.exports = { options, stats, list, create, update, cancel, visible, setOfficials };


const mongoose = require('mongoose');
const crypto = require('crypto');
const { signCameraToken } = require('../../utils/cameraLink');
const { Match, Tournament, TournamentSquad, Team, Player, Venue, User, Scorer, Innings, PlayingXI } = require('../../models');
const apiResponse = require('../../utils/apiResponse');
const catchAsync = require('../../utils/catchAsync');
const { orgIdOf } = require('../../utils/orgId');
const { snapshotXIs } = require('../scoring/scoring.service');
const { registerMatchTeams } = require('../scoring/stats.service');
const { checkMatchPlayers } = require('../schedule/schedule.service');

const objectId = (id) => new mongoose.Types.ObjectId(id);
const GROUPS = {
  live: ['live', 'innings_break'],
  upcoming: ['scheduled', 'toss_done'],
  completed: ['completed'],
  cancelled: ['cancelled', 'abandoned'],
};
const DEFAULT_OVERS = { T20: 20, T10: 10, ODI: 50, Test: null };
const WINDOW_HOURS = { T10: 3, T20: 4, ODI: 9, Test: 24 };   // how long a match "blocks" a team or venue
const FORMATS = Object.keys(DEFAULT_OVERS);

// If tournaments / teams / venues are owned per organizer, put the owner filter here,
// e.g. { tournament: { organizerId: orgId } }. Empty = no extra filter.
// const ownerScope = (orgId) => ({ tournament: {}, team: {}, venue: {} });
const ownerScope = (orgId) => ({
  tournament: { organizerId: orgId },
  // teams are no longer owned by the organizer: a team may be used in a match only when
  // its entry into THAT tournament is approved (checked through TournamentSquad below)
  venue: { createdBy: orgId },
});

const POPULATE = [
  { path: 'teamA', select: 'name logoUrl' },
  { path: 'teamB', select: 'name logoUrl' },
  { path: 'tournamentId', select: 'name' },
  { path: 'venueId', select: 'name address' },
  { path: 'scorerId', select: 'name email' },
  { path: 'toss.winner', select: 'name' },
  { path: 'result.winner', select: 'name logoUrl' },
  { path: 'playerOfMatch.player', select: 'userId', populate: { path: 'userId', select: 'name avatarUrl' } },
];

/* ------------------------------ validation ------------------------------ */

async function validateInput(body, orgId, existing = null) {
  const pick = (k) => (body[k] !== undefined ? body[k] : existing ? existing[k] : undefined);
  const asId = (v) => (v ? String(v) : '');

  // the tournament is fixed once a match exists (match numbers belong to it)
  const tournamentId = existing ? asId(existing.tournamentId) : asId(body.tournamentId);
  const teamA = asId(pick('teamA'));
  const teamB = asId(pick('teamB'));
  const venueId = asId(pick('venueId')) || null;
  const scorerId = asId(pick('scorerId')) || null;
  const format = pick('format') || 'T20';


  // scorerId && scorerId !== asId(existing?.scorerId)
  // ? Scorer.exists({ userId: scorerId, organizerId: orgId, status: 'active' })
  // : true,

  if (!tournamentId) return { error: 'Tournament is required' };
  if (!teamA || !teamB) return { error: 'Both teams are required' };
  if (!scorerId) return { error: 'Assign a scorer to this match. The scorer starts and runs the scoring.' };
  const ids = [tournamentId, teamA, teamB, venueId, scorerId].filter(Boolean);
  if (!ids.every((id) => mongoose.isValidObjectId(id))) return { error: 'Invalid id in request' };
  if (teamA === teamB) return { error: 'Team A and Team B must be different' };
  if (!FORMATS.includes(format)) return { error: 'Invalid format' };

  const scheduledAt = new Date(pick('scheduledAt'));
  if (isNaN(scheduledAt)) return { error: 'A valid match date and time is required' };
  const dateChanged = !existing || scheduledAt.getTime() !== new Date(existing.scheduledAt).getTime();
  if (dateChanged && scheduledAt <= new Date()) return { error: 'Match time must be in the future' };

  let overs = null;
  if (format !== 'Test') {
    const raw =
      body.overs !== undefined && body.overs !== ''
        ? Number(body.overs)
        : existing?.overs ?? DEFAULT_OVERS[format];
    if (!Number.isInteger(raw) || raw < 1 || raw > 50) {
      return { error: 'Overs must be a whole number between 1 and 50' };
    }
    overs = raw;
  }

  const scope = ownerScope(orgId);
  const [tournament, teamCount, venue, scorer] = await Promise.all([
    Tournament.exists({ _id: tournamentId, ...scope.tournament }),
    TournamentSquad.countDocuments({ tournamentId, teamId: { $in: [teamA, teamB] }, approvalStatus: 'approved' }),
    venueId ? Venue.exists({ _id: venueId, ...scope.venue }) : true,
    // scorerId ? User.exists({ _id: scorerId, role: 'scorer' }) : true,
    scorerId && scorerId !== asId(existing?.scorerId)
      ? Scorer.exists({ userId: scorerId, organizerId: orgId, status: 'active' })
      : true,
  ]);
  if (!tournament) return { error: 'Tournament not found' };
  if (teamCount !== 2) return { error: 'Both teams must be approved in this tournament' };
  // a player can be in only one team per date (and never in both teams of the same match)
  const playerClash = await checkMatchPlayers({ tournamentId, teamA, teamB, scheduledAt, excludeMatchId: existing?._id });
  if (playerClash) return { error: playerClash, status: 409 };

  if (!venue) return { error: 'Venue not found' };
  if (!scorer) return { error: 'Scorer not found' };

  // no double-booking of a team or venue around the same time
  const windowMs = WINDOW_HOURS[format] * 3600 * 1000;
  const near = {
    scheduledAt: {
      $gt: new Date(scheduledAt.getTime() - windowMs),
      $lt: new Date(scheduledAt.getTime() + windowMs),
    },
    status: { $in: [...GROUPS.upcoming, ...GROUPS.live] },
    ...(existing && { _id: { $ne: existing._id } }),
  };
  const [teamClash, venueClash] = await Promise.all([
    Match.exists({ ...near, $or: [{ teamA: { $in: [teamA, teamB] } }, { teamB: { $in: [teamA, teamB] } }] }),
    venueId ? Match.exists({ ...near, venueId }) : null,
  ]);
  if (teamClash) return { error: 'One of these teams already has a match around that time', status: 409 };
  if (venueClash) return { error: 'This venue is already booked around that time', status: 409 };
  const parseNames = (v) =>
    (Array.isArray(v) ? v : String(v || '').split(','))
      .map((s) => String(s).trim()).filter(Boolean).slice(0, 3);

  // return { data: { tournamentId, teamA, teamB, venueId, scorerId, format, overs, scheduledAt } };

  return {
    data: {
      tournamentId, teamA, teamB, venueId, scorerId, format, overs, scheduledAt,
      umpires: parseNames(pick('umpires')), tvUmpire: String(pick('tvUmpire') || '').trim()
    }
  };
}

const findMine = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  return Match.findOne({ _id: req.params.id, createdBy: orgIdOf(req) });
};

/* ------------------------------- handlers ------------------------------- */

// GET /matches/options: everything the Schedule form needs in one call
const options = catchAsync(async (req, res) => {
  const orgId = orgIdOf(req);
  const scope = ownerScope(orgIdOf(req));

  const [tournaments, venues, scorerProfiles] = await Promise.all([
    Tournament.find(scope.tournament).select('name format overs').sort({ createdAt: -1 }).limit(200).lean(),
    Venue.find(scope.venue).select('name address').sort({ name: 1 }).limit(200).lean(),
    // was: User.find({ role: 'scorer', status: 'approved' }) - which listed every scorer in the system
    Scorer.find({ organizerId: orgId, status: 'active' }).populate('userId', 'name email').lean(),
  ]);

  // only teams that are APPROVED in one of this organizer's tournaments can be scheduled
  const entries = await TournamentSquad.find({ tournamentId: { $in: tournaments.map((t) => t._id) }, approvalStatus: 'approved' })
    .populate({ path: 'teamId', select: 'name logoUrl status', match: { status: 'active' } })
    .lean();
  const teamsByTournament = {};
  const seen = new Map();
  entries.filter((e) => e.teamId).forEach((e) => {
    const k = String(e.tournamentId);
    (teamsByTournament[k] = teamsByTournament[k] || []).push({ _id: e.teamId._id, name: e.teamId.name, logoUrl: e.teamId.logoUrl });
    seen.set(String(e.teamId._id), { _id: e.teamId._id, name: e.teamId.name, logoUrl: e.teamId.logoUrl });
  });
  const teams = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));

  const scorers = scorerProfiles
    .filter((p) => p.userId)
    .map((p) => ({ _id: p.userId._id, name: p.userId.name, email: p.userId.email }));

  apiResponse(res, 200, 'Options fetched', { tournaments, teams, teamsByTournament, venues, scorers });
});

// GET /matches/stats
const stats = catchAsync(async (req, res) => {
  const base = { createdBy: orgIdOf(req) };
  const now = new Date();
  const in7 = new Date(now.getTime() + 7 * 24 * 3600 * 1000);

  const [byStatus, next7] = await Promise.all([
    Match.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Match.countDocuments({ ...base, status: { $in: GROUPS.upcoming }, scheduledAt: { $gte: now, $lte: in7 } }),
  ]);
  const c = Object.fromEntries(byStatus.map((x) => [x._id, x.count]));
  const sum = (arr) => arr.reduce((n, s) => n + (c[s] || 0), 0);

  apiResponse(res, 200, 'Match stats', {
    total: byStatus.reduce((n, x) => n + x.count, 0),
    live: sum(GROUPS.live),
    upcoming: sum(GROUPS.upcoming),
    upcomingNext7Days: next7,
    completed: sum(GROUPS.completed),
    cancelled: sum(GROUPS.cancelled),
  });
});

// GET /matches?status=all|live|upcoming|completed|cancelled&page&limit&tournamentId
const list = catchAsync(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
  const { status = 'all', tournamentId } = req.query;

  const filter = { createdBy: orgIdOf(req) };
  if (GROUPS[status]) filter.status = { $in: GROUPS[status] };
  if (tournamentId && mongoose.isValidObjectId(tournamentId)) filter.tournamentId = tournamentId;

  const soonestFirst = status === 'upcoming' || status === 'live';

  const [items, total] = await Promise.all([
    Match.find(filter)
      .populate(POPULATE)
      .sort({ scheduledAt: soonestFirst ? 1 : -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Match.countDocuments(filter),
  ]);

  const idss = items.map((m) => m._id);
  const inningsDocs = idss.length
    ? await Innings.find({ matchId: { $in: idss } })
      .sort({ inningsNumber: 1 })
      .select('matchId inningsNumber battingTeam totalRuns totalWickets totalOvers legalBalls target status')
      .lean()
    : [];
  const byMatch = {};
  inningsDocs.forEach((i) => {
    const k = String(i.matchId);
    if (!byMatch[k]) byMatch[k] = [];
    byMatch[k].push(i);
  });

  items.forEach((m) => { m.innings = byMatch[String(m._id)] || []; });
  apiResponse(res, 200, 'Matches fetched', { items, total, page, limit });
});

// POST /matches
// const create = catchAsync(async (req, res) => {
//   const orgId = orgIdOf(req);
//   const { error, data, status } = await validateInput(req.body, orgId);
//   if (error) return apiResponse(res, status || 400, error);
//   const [teamA, teamB] = await Promise.all([
//     PlayingXI.findOne({ teamId: objectId(data.teamA) }),
//     PlayingXI.findOne({ teamId: objectId(data.teamB) })
//   ]);
//   if (!teamA) return apiResponse(res, 400, 'TeamA does not created their playingXL yet!');
//   if (!teamB) return apiResponse(res, 400, 'TeamB does not created their playingXL yet!');

//   const last = await Match.findOne({ tournamentId: data.tournamentId })
//     .sort({ matchNumber: -1 }).select('matchNumber').lean();
//   const match = await Match.create({ ...data, matchNumber: (last?.matchNumber || 0) + 1, createdBy: orgId });
//   await Promise.all([
//     PlayingXI.updateOne(
//       { _id: teamA._id },
//       { $set: { matchId: match._id } }
//     ),
//     PlayingXI.updateOne(
//       { _id: teamB._id },
//       { $set: { matchId: match._id } }
//     )
//   ]);
//   const populated = await Match.findById(match._id).populate(POPULATE).lean();
//   apiResponse(res, 201, 'Match scheduled', populated);
// });

const create = catchAsync(async (req, res) => {
  const orgId = orgIdOf(req);
  const { error, data, status } = await validateInput(req.body, orgId);
  if (error) return apiResponse(res, status || 400, error);

  const last = await Match.findOne({ tournamentId: data.tournamentId })
    .sort({ matchNumber: -1 }).select('matchNumber').lean();
  const match = await Match.create({ ...data, matchNumber: (last?.matchNumber || 0) + 1, createdBy: orgId });

  try {
    await snapshotXIs(match);   // checks both teams have an XI, then copies each one for this match
    await registerMatchTeams(match);
    const populated = await Match.findById(match._id).populate(POPULATE).lean();
    return apiResponse(res, 201, 'Match scheduled', populated);
  } catch (err) {
    // anything failed: remove the match and its copies
    await Promise.all([
      Match.deleteOne({ _id: match._id }),
      PlayingXI.deleteMany({ matchId: match._id }),
    ]);
    throw err;
  }
});

// PATCH /matches/:id: only before the match has started
const update = catchAsync(async (req, res) => {
  const match = await findMine(req);
  if (!match) return apiResponse(res, 404, 'Match not found');
  if (match.status !== 'scheduled') {
    return apiResponse(res, 400, 'Only matches that have not started can be edited');
  }

  const { error, data, status } = await validateInput(req.body, orgIdOf(req), match);
  if (error) return apiResponse(res, status || 400, error);

  Object.assign(match, data);
  await match.save();
  const populated = await Match.findById(match._id).populate(POPULATE).lean();
  apiResponse(res, 200, 'Match updated', populated);
});

// PATCH /matches/:id/cancel
const cancel = catchAsync(async (req, res) => {
  const match = await findMine(req);
  if (!match) return apiResponse(res, 404, 'Match not found');
  if (!GROUPS.upcoming.includes(match.status)) {
    return apiResponse(res, 400, 'Only upcoming matches can be cancelled');
  }
  match.status = 'cancelled';
  match.cancelReason = String(req.body.reason || '').trim().slice(0, 300);
  await match.save();
  apiResponse(res, 200, 'Match cancelled');
});

const visible = catchAsync(async (req, res) => {
  const group = GROUPS[req.query.group] ? req.query.group : 'upcoming';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

  let filter;
  let me = null;
  if (req.user.role === 'organizer') {
    filter = { createdBy: req.user.id };
  } else {
    let ownerId = req.user.id; // captain: his own teams
    if (req.user.role === 'player') {
      me = await Player.findOne({ userId: req.user.id }).select('forPlayer').lean();
      ownerId = me?.forPlayer || null; // outsider: no group, no teams
    }
    const teamIds = ownerId ? await Team.find({ managerId: ownerId }).distinct('_id') : [];
    filter = { $or: [{ teamA: { $in: teamIds } }, { teamB: { $in: teamIds } }] }; // empty list matches nothing
  }
  filter.status = { $in: GROUPS[group] };

  const [rows, total] = await Promise.all([
    Match.find(filter)
      .select('tournamentId teamA teamB venueId format overs scheduledAt status result matchNumber')
      .populate('teamA teamB', 'name logoUrl')
      .populate('tournamentId', 'name')
      .populate('venueId', 'name')
      .populate('result.winner', 'name')
      .sort({ scheduledAt: group === 'upcoming' ? 1 : -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Match.countDocuments(filter),
  ]);

  // for a player: is he in the squad of one of the two teams?
  let squadKeys = new Set();
  if (me) {
    const playerId = (await Player.findOne({ userId: req.user.id }).select('_id').lean())?._id;
    const entries = await TournamentSquad.find({
      approvalStatus: 'approved',
      players: playerId,
      tournamentId: { $in: rows.map((m) => m.tournamentId?._id) },
    }).select('tournamentId teamId').lean();
    squadKeys = new Set(entries.map((e) => `${e.tournamentId}:${e.teamId}`));
  }

  const items = rows.map((m) => ({
    _id: m._id,
    status: m.status,
    format: m.format,
    overs: m.overs,
    matchNumber: m.matchNumber,
    scheduledAt: m.scheduledAt,
    tournament: m.tournamentId?.name,
    venue: m.venueId?.name,
    teamA: m.teamA && { _id: m.teamA._id, name: m.teamA.name, logoUrl: m.teamA.logoUrl },
    teamB: m.teamB && { _id: m.teamB._id, name: m.teamB.name, logoUrl: m.teamB.logoUrl },
    result: m.status === 'completed' ? { summary: m.result?.summary, margin: m.result?.margin, winner: m.result?.winner?.name } : null,
    ...(me && { inSquad: squadKeys.has(`${m.tournamentId?._id}:${m.teamA?._id}`) || squadKeys.has(`${m.tournamentId?._id}:${m.teamB?._id}`) }),
  }));
  apiResponse(res, 200, 'Matches', { items, total, page, limit });
});

/* PATCH /matches/:id/officials   { scorerId?: id, umpires?: [name, name], tvUmpire?: name, matchReferee?: name }
   Works until the match is over, so the officials of a LIVE match can still be changed.
   Nobody can hold two roles in one match, or work two overlapping matches of this organizer. */
const setOfficials = catchAsync(async (req, res) => {
  const orgId = orgIdOf(req);
  const match = await findMine(req);
  if (!match) return apiResponse(res, 404, 'Match not found');
  if (![...GROUPS.upcoming, ...GROUPS.live].includes(match.status)) {
    return apiResponse(res, 400, 'Officials can only be changed before the match ends');
  }

  const body = req.body || {};
  const has = (k) => body[k] !== undefined;
  const clean = (v) => String(v || '').trim().slice(0, 60);
  const next = {};

  if (has('scorerId')) {
    const id = body.scorerId ? String(body.scorerId) : null;
    if (!id) return apiResponse(res, 400, 'A match must have a scorer. Pick another scorer instead of removing him.');
    if (!mongoose.isValidObjectId(id)) return apiResponse(res, 400, 'Invalid scorer');
    if (!(await Scorer.exists({ userId: id, organizerId: orgId, status: 'active' }))) {
      return apiResponse(res, 404, 'Scorer not found');
    }
    next.scorerId = id;
  }
  if (has('umpires')) {
    const list = (Array.isArray(body.umpires) ? body.umpires : String(body.umpires || '').split(',')).map(clean).filter(Boolean);
    if (list.length > 3) return apiResponse(res, 400, 'A match can have at most 3 umpires');
    next.umpires = list;
  }
  if (has('tvUmpire')) next.tvUmpire = clean(body.tvUmpire);
  if (has('matchReferee')) next.matchReferee = clean(body.matchReferee);

  // the same person cannot be listed twice in this match
  const people = [
    ...(next.umpires !== undefined ? next.umpires : match.umpires || []),
    next.tvUmpire !== undefined ? next.tvUmpire : match.tvUmpire,
    next.matchReferee !== undefined ? next.matchReferee : match.matchReferee,
  ].filter(Boolean);
  const lower = people.map((n) => n.toLowerCase());
  if (new Set(lower).size !== lower.length) return apiResponse(res, 400, 'The same person is listed twice in this match');

  // nobody can work two matches at the same time
  const scorer = next.scorerId !== undefined ? next.scorerId : match.scorerId ? String(match.scorerId) : null;
  const windowMs = WINDOW_HOURS[match.format] * 3600 * 1000;
  const when = new Date(match.scheduledAt).getTime();
  const others = await Match.find({
    createdBy: orgId,
    _id: { $ne: match._id },
    status: { $in: [...GROUPS.upcoming, ...GROUPS.live] },
    scheduledAt: { $gt: new Date(when - windowMs), $lt: new Date(when + windowMs) },
  }).select('scorerId umpires tvUmpire matchReferee teamA teamB').populate('teamA teamB', 'name').lean();

  for (const o of others) {
    const label = `${o.teamA?.name} vs ${o.teamB?.name}`;
    if (scorer && String(o.scorerId) === scorer) {
      return apiResponse(res, 409, `This scorer is already assigned to ${label} around that time`);
    }
    const busy = new Set([...(o.umpires || []), o.tvUmpire, o.matchReferee].filter(Boolean).map((n) => n.toLowerCase()));
    const clash = people.find((n) => busy.has(n.toLowerCase()));
    if (clash) return apiResponse(res, 409, `${clash} is already assigned to ${label} around that time`);
  }

  Object.assign(match, next);
  await match.save();
  const populated = await Match.findById(match._id).populate(POPULATE).lean();
  apiResponse(res, 200, 'Officials updated', populated);
});

// module.exports = { options, stats, list, create, update, cancel };
/* POST /matches/:id/camera-link   { reset?: true }
   The link works without a login. reset makes a new one and switches off the old one. */
const cameraLink = catchAsync(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return apiResponse(res, 404, 'Match not found');
  const match = await Match.findOne({ _id: req.params.id, createdBy: orgIdOf(req) }).select('+cameraKey');
  if (!match) return apiResponse(res, 404, 'Match not found');
  if (!['scheduled', 'toss_done', 'live', 'innings_break'].includes(match.status)) {
    return apiResponse(res, 400, 'This match is already over');
  }
  if (!match.cameraKey || req.body?.reset) {
    match.cameraKey = crypto.randomBytes(12).toString('hex');
    await match.save();
  }
  apiResponse(res, 200, 'Camera link', { token: signCameraToken(match) });
});

module.exports = { options, stats, list, create, update, cancel, visible, setOfficials, cameraLink };