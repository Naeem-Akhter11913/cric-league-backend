// const mongoose = require('mongoose');
// const { Match, User, Scorer } = require('../../models');
// const apiResponse = require('../../utils/apiResponse');
// const catchAsync = require('../../utils/catchAsync');
// const ApiError = require('../../utils/apiError');
// const svc = require('./scoring.service');
// const { istDayRange } = require('../schedule/schedule.service');
// const { LIVE, UPCOMING, MATCH_FIELDS, withRefs, shapeMatchLists } = require('../organizer/matchCards');
// const { opensAt, isOpen, OPEN_BEFORE_MIN } = require('./scoringWindow');
// const { broadcastBallScored, broadcastInningsEnd, broadcastMatchCompleted } = require('../../sockets/liveScore.socket');

// // WHO MAY DO WHAT
// //   look at a match (state, live score): the assigned scorer, or the organizer who owns the match
// //   change the score (toss, innings, batter, bowler, balls, undo): ONLY the scorer assigned to that match
// const canView = (user, match) => {
//   if (user.role === 'scorer') return String(match.scorerId || '') === String(user.id);
//   if (user.role === 'organizer') return String(match.createdBy) === String(user.id);
//   return false;
// };

// const getMatch = async (req, { write = false } = {}) => {
//   const { matchId } = req.params;
//   const match = mongoose.isValidObjectId(matchId) ? await Match.findById(matchId) : null;
//   if (!match) throw new ApiError(404, 'Match not found');
//   if (write) {
//     const assigned = req.user.role === 'scorer' && String(match.scorerId || '') === String(req.user.id);
//     if (!assigned) throw new ApiError(403, 'Only the scorer assigned to this match can score it');
//   } else if (!canView(req.user, match)) {
//     throw new ApiError(403, 'You do not have access to this match');
//   }
//   return match;
// };

// // the first step (toss) is only possible shortly before the match starts
// const assertScoringOpen = (match) => {
//   if (isOpen(match)) return;
//   const at = opensAt(match).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
//   throw new ApiError(409, `Scoring opens at ${at} (IST)`);
// };

// const safeEmit = (fn, matchId, payload) => {
//   try { fn(matchId, payload); } catch (e) { /* sockets are optional */ }
// };

// const respond = async (res, match, message) =>
//   apiResponse(res, 200, message, await svc.buildState(match._id));

// // GET /scoring/my-matches
// const myMatches = catchAsync(async (req, res) => {
//   const filter = req.user.role === 'scorer' ?
//     { scorerId: req.user.id } :
//     { createdBy: req.user.id };
//   filter.status = { $in: ['scheduled', 'toss_done', 'live', 'innings_break'] };
//   const items = await Match.find(filter)
//     .sort({ scheduledAt: 1 }).limit(50)
//     .populate('teamA teamB', 'name logoUrl')
//     .populate('tournamentId', 'name')
//     .populate('venueId', 'name')
//     .lean();
//   apiResponse(res, 200, 'Matches fetched', { items });
// });

// const state = catchAsync(async (req, res) => {
//   const match = await getMatch(req);
//   await respond(res, match, 'Match state');
// });

// const toss = catchAsync(async (req, res) => {
//   const match = await getMatch(req, { write: true });
//   assertScoringOpen(match);
//   await svc.recordToss(match, req.body);
//   await respond(res, match, 'Toss recorded');
// });

// const startInnings = catchAsync(async (req, res) => {
//   const match = await getMatch(req, { write: true });
//   await svc.startInnings(match, req.body);
//   await respond(res, match, 'Innings started');
// });

// const selectBatter = catchAsync(async (req, res) => {
//   const match = await getMatch(req, { write: true });
//   await svc.selectBatter(match, req.body.playerId);
//   await respond(res, match, 'Batter selected');
// });

// const selectBowler = catchAsync(async (req, res) => {
//   const match = await getMatch(req, { write: true });
//   await svc.selectBowler(match, req.body.playerId);
//   await respond(res, match, 'Bowler selected');
// });

// const recordBall = catchAsync(async (req, res) => {
//   const match = await getMatch(req, { write: true });
//   const outcome = await svc.recordBall(match, req.user.id, req.body);
//   const data = await svc.buildState(match._id);

//   if (!outcome.duplicate) {
//     const c = data.current;
//     safeEmit(broadcastBallScored, match._id, { matchId: match._id, runs: c.runs, wickets: c.wickets, overs: c.overs, lastBalls: c.lastBalls });
//     if (outcome.endReason && c.number === 1) safeEmit(broadcastInningsEnd, match._id, { matchId: match._id, innings: data.innings });
//     if (data.match.status === 'completed') safeEmit(broadcastMatchCompleted, match._id, { matchId: match._id, result: data.match.result });
//   }
//   apiResponse(res, 200, 'Ball recorded', data);
// });

// const undo = catchAsync(async (req, res) => {
//   const match = await getMatch(req, { write: true });
//   await svc.undoLastBall(match, req.user.id);
//   const data = await svc.buildState(match._id);
//   if (data.current) {
//     safeEmit(broadcastBallScored, match._id, { matchId: match._id, runs: data.current.runs, wickets: data.current.wickets, overs: data.current.overs, lastBalls: data.current.lastBalls });
//   }

//   apiResponse(res, 200, 'Last ball removed', data);
// });

// const live = catchAsync(async (req, res) => {
//   const match = await getMatch(req);
//   apiResponse(res, 200, 'Live score', await svc.buildLive(match._id));
// });

// // GET /scoring/dashboard   (scorer only)  the matches assigned to ME, ready to start scoring
// const dashboard = catchAsync(async (req, res) => {
//   const userId = req.user.id;
//   const profile = await Scorer.findOne({ userId }).lean();
//   const [me, org] = await Promise.all([
//     User.findById(userId).select('name').lean(),
//     profile?.organizerId ? User.findById(profile.organizerId).select('name').lean() : null,
//   ]);
//   const { end } = istDayRange(new Date());
//   const mine = { scorerId: userId };
//   const top = (q) => withRefs(q.select(MATCH_FIELDS)).lean();

//   const [live, today, upcoming, recent] = await Promise.all([
//     top(Match.find({ ...mine, status: { $in: LIVE } }).sort({ scheduledAt: -1 }).limit(20)),
//     // today's matches AND any that were due earlier but have not been started yet
//     top(Match.find({ ...mine, status: { $in: UPCOMING }, scheduledAt: { $lt: end } }).sort({ scheduledAt: 1 }).limit(20)),
//     top(Match.find({ ...mine, status: { $in: UPCOMING }, scheduledAt: { $gte: end } }).sort({ scheduledAt: 1 }).limit(30)),
//     top(Match.find({ ...mine, status: 'completed' }).sort({ scheduledAt: -1 }).limit(10)),
//   ]);

//   const shaped = await shapeMatchLists({ live, today, upcoming, recent }, null);
//   // can this match be opened for scoring right now?
//   const withScoring = (m) => ({ ...m, scoring: { opensAt: opensAt(m), canOpen: isOpen(m) } });
//   const matches = Object.fromEntries(Object.entries(shaped).map(([k, v]) => [k, v.map(withScoring)]));

//   apiResponse(res, 200, 'Scorer dashboard', {
//     scorer: {
//       name: me?.name || '',
//       organization: org?.name || null,
//       matchesScored: profile?.matchesScored || 0,
//       ballsRecorded: profile?.ballsRecorded || 0,
//     },
//     counts: { live: live.length, today: today.length, upcoming: upcoming.length, completed: recent.length },
//     scoringOpensBeforeMinutes: OPEN_BEFORE_MIN,
//     matches,
//   });
// });

// module.exports = { dashboard, myMatches, state, live, toss, startInnings, selectBatter, selectBowler, recordBall, undo };



const mongoose = require('mongoose');
const { Match, User, Scorer } = require('../../models');
const apiResponse = require('../../utils/apiResponse');
const catchAsync = require('../../utils/catchAsync');
const ApiError = require('../../utils/apiError');
const svc = require('./scoring.service');
const { istDayRange } = require('../schedule/schedule.service');
const { LIVE, UPCOMING, MATCH_FIELDS, withRefs, shapeMatchLists } = require('../organizer/matchCards');
const { opensAt, isOpen, OPEN_BEFORE_MIN } = require('./scoringWindow');
const { broadcastScoreChanged, broadcastBallScored, broadcastInningsEnd, broadcastMatchCompleted } = require('../../sockets/liveScore.socket');

// WHO MAY DO WHAT
//   look at a match (state, live score): the assigned scorer, or the organizer who owns the match
//   change the score (toss, innings, batter, bowler, balls, undo): ONLY the scorer assigned to that match
const canView = (user, match) => {
  if (user.role === 'scorer') return String(match.scorerId || '') === String(user.id);
  if (user.role === 'organizer') return String(match.createdBy) === String(user.id);
  return false;
};

const getMatch = async (req, { write = false } = {}) => {
  const { matchId } = req.params;
  const match = mongoose.isValidObjectId(matchId) ? await Match.findById(matchId) : null;
  if (!match) throw new ApiError(404, 'Match not found');
  if (write) {
    const assigned = req.user.role === 'scorer' && String(match.scorerId || '') === String(req.user.id);
    if (!assigned) throw new ApiError(403, 'Only the scorer assigned to this match can score it');
  } else if (!canView(req.user, match)) {
    throw new ApiError(403, 'You do not have access to this match');
  }
  return match;
};

// the first step (toss) is only possible shortly before the match starts
const assertScoringOpen = (match) => {
  if (isOpen(match)) return;
  const at = opensAt(match).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  throw new ApiError(409, `Scoring opens at ${at} (IST)`);
};

const safeEmit = (fn, matchId, payload) => {
  try { fn(matchId, payload); } catch (e) { /* sockets are optional */ }
};

const respond = async (res, match, message) =>
  apiResponse(res, 200, message, await svc.buildState(match._id));

// after a change made by the scorer: tell the live viewers at once
const changed = (res, match, message) => {
    safeEmit(broadcastScoreChanged, match._id);
    return respond(res, match, message);
};

// GET /scoring/my-matches
const myMatches = catchAsync(async (req, res) => {
  const filter = req.user.role === 'scorer' ?
    { scorerId: req.user.id } :
    { createdBy: req.user.id };
  filter.status = { $in: ['scheduled', 'toss_done', 'live', 'innings_break'] };
  const items = await Match.find(filter)
    .sort({ scheduledAt: 1 }).limit(50)
    .populate('teamA teamB', 'name logoUrl')
    .populate('tournamentId', 'name')
    .populate('venueId', 'name')
    .lean();
  apiResponse(res, 200, 'Matches fetched', { items });
});

const state = catchAsync(async (req, res) => {
  const match = await getMatch(req);
  await respond(res, match, 'Match state');
});

const toss = catchAsync(async (req, res) => {
  const match = await getMatch(req, { write: true });
  assertScoringOpen(match);
  await svc.recordToss(match, req.body);
  await changed(res, match, 'Toss recorded');
});

const startInnings = catchAsync(async (req, res) => {
  const match = await getMatch(req, { write: true });
  await svc.startInnings(match, req.body);
  await changed(res, match, 'Innings started');
});

const selectBatter = catchAsync(async (req, res) => {
  const match = await getMatch(req, { write: true });
  await svc.selectBatter(match, req.body.playerId);
  await changed(res, match, 'Batter selected');
});

const selectBowler = catchAsync(async (req, res) => {
  const match = await getMatch(req, { write: true });
  await svc.selectBowler(match, req.body.playerId);
  await changed(res, match, 'Bowler selected');
});

const recordBall = catchAsync(async (req, res) => {
  const match = await getMatch(req, { write: true });
  const outcome = await svc.recordBall(match, req.user.id, req.body);
  const data = await svc.buildState(match._id);

  if (!outcome.duplicate) {
    const c = data.current;
    safeEmit(broadcastBallScored, match._id, { matchId: match._id, runs: c.runs, wickets: c.wickets, overs: c.overs, lastBalls: c.lastBalls });
    if (outcome.endReason && c.number === 1) safeEmit(broadcastInningsEnd, match._id, { matchId: match._id, innings: data.innings });
    if (data.match.status === 'completed') safeEmit(broadcastMatchCompleted, match._id, { matchId: match._id, result: data.match.result });
  }
  apiResponse(res, 200, 'Ball recorded', data);
});

const undo = catchAsync(async (req, res) => {
  const match = await getMatch(req, { write: true });
  await svc.undoLastBall(match, req.user.id);
  const data = await svc.buildState(match._id);
  if (data.current) {
    safeEmit(broadcastBallScored, match._id, { matchId: match._id, runs: data.current.runs, wickets: data.current.wickets, overs: data.current.overs, lastBalls: data.current.lastBalls });
  }

  apiResponse(res, 200, 'Last ball removed', data);
});

const live = catchAsync(async (req, res) => {
  const match = await getMatch(req);
  apiResponse(res, 200, 'Live score', await svc.buildLive(match._id));
});

// GET /scoring/dashboard   (scorer only)  the matches assigned to ME, ready to start scoring
const dashboard = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const profile = await Scorer.findOne({ userId }).lean();
  const [me, org] = await Promise.all([
    User.findById(userId).select('name').lean(),
    profile?.organizerId ? User.findById(profile.organizerId).select('name').lean() : null,
  ]);
  const { end } = istDayRange(new Date());
  const mine = { scorerId: userId };
  const top = (q) => withRefs(q.select(MATCH_FIELDS)).lean();

  const [live, today, upcoming, recent] = await Promise.all([
    top(Match.find({ ...mine, status: { $in: LIVE } }).sort({ scheduledAt: -1 }).limit(20)),
    // today's matches AND any that were due earlier but have not been started yet
    top(Match.find({ ...mine, status: { $in: UPCOMING }, scheduledAt: { $lt: end } }).sort({ scheduledAt: 1 }).limit(20)),
    top(Match.find({ ...mine, status: { $in: UPCOMING }, scheduledAt: { $gte: end } }).sort({ scheduledAt: 1 }).limit(30)),
    top(Match.find({ ...mine, status: 'completed' }).sort({ scheduledAt: -1 }).limit(10)),
  ]);

  const shaped = await shapeMatchLists({ live, today, upcoming, recent }, null);
  // can this match be opened for scoring right now?
  const withScoring = (m) => ({ ...m, scoring: { opensAt: opensAt(m), canOpen: isOpen(m) } });
  const matches = Object.fromEntries(Object.entries(shaped).map(([k, v]) => [k, v.map(withScoring)]));

  apiResponse(res, 200, 'Scorer dashboard', {
    scorer: {
      name: me?.name || '',
      organization: org?.name || null,
      matchesScored: profile?.matchesScored || 0,
      ballsRecorded: profile?.ballsRecorded || 0,
    },
    counts: { live: live.length, today: today.length, upcoming: upcoming.length, completed: recent.length },
    scoringOpensBeforeMinutes: OPEN_BEFORE_MIN,
    matches,
  });
});

module.exports = { dashboard, myMatches, state, live, toss, startInnings, selectBatter, selectBowler, recordBall, undo };