// const mongoose = require('mongoose');
// const { Match, Innings } = require('../../models');
// const catchAsync = require('../../utils/catchAsync');
// const apiResponse = require('../../utils/apiResponse');
// const ApiError = require('../../utils/apiError');
// const scoring = require('../scoring/scoring.service');

// /*  PUBLIC = no login. Only LIVE and FINISHED matches are ever returned.
//  *  Upcoming matches, teams, squads and Playing XIs are never exposed here.            */

// const STATUSES = { live: ['live', 'innings_break'], completed: ['completed'] };
// const PUBLIC_STATUS = [...STATUSES.live, ...STATUSES.completed];
// const brief = (t) => t && { _id: t._id, name: t.name, logoUrl: t.logoUrl };

// // GET /public/scores?status=live|completed&page=&limit=
// const scores = catchAsync(async (req, res) => {
//   const group = STATUSES[req.query.status] ? req.query.status : 'live';
//   const page = Math.max(1, Number(req.query.page) || 1);
//   const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
//   const filter = { status: { $in: STATUSES[group] } };

//   const [rows, total] = await Promise.all([
//     Match.find(filter)
//       .select('tournamentId teamA teamB venueId format overs scheduledAt status result matchNumber')
//       .populate('teamA teamB', 'name logoUrl')
//       .populate('tournamentId', 'name')
//       .populate('venueId', 'name')
//       .populate('result.winner', 'name')
//       .sort({ scheduledAt: -1 })
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .lean(),
//     Match.countDocuments(filter),
//   ]);

//   const innings = await Innings.find({ matchId: { $in: rows.map((m) => m._id) } })
//     .sort({ inningsNumber: 1 })
//     .select('matchId inningsNumber battingTeam totalRuns totalWickets totalOvers status')
//     .lean();
//   const byMatch = {};
//   innings.forEach((i) => (byMatch[String(i.matchId)] = byMatch[String(i.matchId)] || []).push(i));

//   const items = rows.map((m) => ({
//     _id: m._id,
//     status: m.status,
//     format: m.format,
//     overs: m.overs,
//     matchNumber: m.matchNumber,
//     scheduledAt: m.scheduledAt,
//     tournament: m.tournamentId?.name,
//     venue: m.venueId?.name,
//     teamA: brief(m.teamA),
//     teamB: brief(m.teamB),
//     innings: (byMatch[String(m._id)] || []).map((i) => ({
//       number: i.inningsNumber,
//       battingTeam: String(i.battingTeam) === String(m.teamA?._id) ? m.teamA?.name : m.teamB?.name,
//       runs: i.totalRuns,
//       wickets: i.totalWickets,
//       overs: i.totalOvers,
//       status: i.status,
//     })),
//     result: m.status === 'completed'
//       ? { summary: m.result?.summary, margin: m.result?.margin, winner: m.result?.winner?.name, isTie: !!m.result?.isTie }
//       : null,
//   }));

//   res.set('Cache-Control', 'public, max-age=5');
//   apiResponse(res, 200, 'Scores', { items, total, page, limit });
// });

// // GET /public/scores/:id   full live score / scorecard of ONE live or finished match
// const scoreDetail = catchAsync(async (req, res) => {
//   if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid match id');
//   const match = await Match.findById(req.params.id).select('status').lean();
//   if (!match || !PUBLIC_STATUS.includes(match.status)) throw new ApiError(404, 'Match not found'); // upcoming / cancelled stay hidden
//   res.set('Cache-Control', 'public, max-age=5');
//   apiResponse(res, 200, 'Match', await scoring.buildLive(match._id));
// });

// module.exports = { scores, scoreDetail };



const mongoose = require('mongoose');
const { Match, Innings } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const scoring = require('../scoring/scoring.service');
const { readCameraToken } = require('../../utils/cameraLink');

/*  PUBLIC = no login. Only LIVE and FINISHED matches are ever returned.
 *  Upcoming matches, teams, squads and Playing XIs are never exposed here.            */

const STATUSES = { live: ['live', 'innings_break'], completed: ['completed'] };
const PUBLIC_STATUS = [...STATUSES.live, ...STATUSES.completed];
const brief = (t) => t && { _id: t._id, name: t.name, logoUrl: t.logoUrl };

// GET /public/scores?status=live|completed&page=&limit=
const scores = catchAsync(async (req, res) => {
  const group = STATUSES[req.query.status] ? req.query.status : 'live';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter = { status: { $in: STATUSES[group] } };

  const [rows, total] = await Promise.all([
    Match.find(filter)
      .select('tournamentId teamA teamB venueId format overs scheduledAt status result matchNumber')
      .populate('teamA teamB', 'name logoUrl')
      .populate('tournamentId', 'name')
      .populate('venueId', 'name')
      .populate('result.winner', 'name')
      .sort({ scheduledAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Match.countDocuments(filter),
  ]);

  const innings = await Innings.find({ matchId: { $in: rows.map((m) => m._id) } })
    .sort({ inningsNumber: 1 })
    .select('matchId inningsNumber battingTeam totalRuns totalWickets totalOvers status')
    .lean();
  const byMatch = {};
  innings.forEach((i) => (byMatch[String(i.matchId)] = byMatch[String(i.matchId)] || []).push(i));

  const items = rows.map((m) => ({
    _id: m._id,
    status: m.status,
    format: m.format,
    overs: m.overs,
    matchNumber: m.matchNumber,
    scheduledAt: m.scheduledAt,
    tournament: m.tournamentId?.name,
    venue: m.venueId?.name,
    teamA: brief(m.teamA),
    teamB: brief(m.teamB),
    innings: (byMatch[String(m._id)] || []).map((i) => ({
      number: i.inningsNumber,
      battingTeam: String(i.battingTeam) === String(m.teamA?._id) ? m.teamA?.name : m.teamB?.name,
      runs: i.totalRuns,
      wickets: i.totalWickets,
      overs: i.totalOvers,
      status: i.status,
    })),
    result: m.status === 'completed'
      ? { summary: m.result?.summary, margin: m.result?.margin, winner: m.result?.winner?.name, isTie: !!m.result?.isTie }
      : null,
  }));

  res.set('Cache-Control', 'public, max-age=5');
  apiResponse(res, 200, 'Scores', { items, total, page, limit });
});

// GET /public/scores/:id   full live score / scorecard of ONE live or finished match
const scoreDetail = catchAsync(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid match id');
  const match = await Match.findById(req.params.id).select('status').lean();
  if (!match || !PUBLIC_STATUS.includes(match.status)) throw new ApiError(404, 'Match not found'); // upcoming / cancelled stay hidden
  res.set('Cache-Control', 'public, max-age=5');
  apiResponse(res, 200, 'Match', await scoring.buildLive(match._id));
});

// GET /public/camera/:token   score for the person holding a camera link (also before the match is live)
const camera = catchAsync(async (req, res) => {
  const link = readCameraToken(req.params.token);
  const match = link && (await Match.findById(link.m).select('+cameraKey status').lean());
  if (!match || match.cameraKey !== link.k || ['cancelled', 'abandoned'].includes(match.status)) {
    throw new ApiError(404, 'This camera link no longer works. Ask the organizer for a new one.');
  }
  res.set('Cache-Control', 'no-store');
  apiResponse(res, 200, 'Camera', await scoring.buildLive(match._id));
});

module.exports = { scores, scoreDetail, camera };