// Everything here is for super admins only (see broadcast.routes.js): all organizations, all matches.
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Match, Tournament, User } = require('../../models');
const apiResponse = require('../../utils/apiResponse');
const catchAsync = require('../../utils/catchAsync');
const { signCameraToken } = require('../../utils/cameraLink');
const camera = require('./camera.socket');

const ON_AIR = ['toss_done', 'live', 'innings_break']; // toss is done and the match is not over
const isId = mongoose.isValidObjectId;

const organizations = catchAsync(async (req, res) => {
  const items = await User.find({ role: 'organizer' }).select('name email').sort({ name: 1 }).lean();
  apiResponse(res, 200, 'Organizations', { items });
});

const tournaments = catchAsync(async (req, res) => {
  const { organizerId } = req.query;
  const items = isId(organizerId)
    ? await Tournament.find({ organizerId }).select('name').sort({ createdAt: -1 }).lean()
    : [];
  apiResponse(res, 200, 'Tournaments', { items });
});

const matches = catchAsync(async (req, res) => {
  const { tournamentId } = req.query;
  const items = isId(tournamentId)
    ? await Match.find({ tournamentId, status: { $in: ON_AIR } })
        .select('matchNumber status scheduledAt teamA teamB')
        .populate('teamA teamB', 'name').sort({ scheduledAt: 1 }).lean()
    : [];
  apiResponse(res, 200, 'Matches', { items });
});

// loads the match of /matches/:id/...
const withMatch = (handler) => catchAsync(async (req, res) => {
  const match = isId(req.params.id) ? await Match.findById(req.params.id).select('+cameraKey status scheduledAt') : null;
  if (!match) return apiResponse(res, 404, 'Match not found');
  return handler(req, res, match, String(match._id));
});

const status = withMatch((req, res, match, id) => apiResponse(res, 200, 'Broadcast', camera.statusOf(id)));

// POST { reset?: true }   the link works without a login; reset switches off the old one
const link = withMatch(async (req, res, match, id) => {
  if (!ON_AIR.includes(match.status)) return apiResponse(res, 400, 'The toss is not done yet, or the match is over');
  if (!match.cameraKey || req.body?.reset) {
    match.cameraKey = crypto.randomBytes(12).toString('hex');
    await match.save();
    camera.disconnect(id, 'This camera link no longer works. Ask for a new one.');
  }
  apiResponse(res, 200, 'Camera link', { token: signCameraToken(match) });
});

// runs a camera action and turns its error message into a 409
const act = (run) => withMatch((req, res, match, id) => {
  try {
    run(req.body || {}, id);
  } catch (err) {
    return apiResponse(res, 409, err.message);
  }
  return apiResponse(res, 200, 'Done', camera.statusOf(id));
});

// POST { action: 'start' | 'stop' | 'mute' | 'unmute' | 'flip' }
const command = act(({ action }, id) => camera.sendCommand(id, action));

// POST { live: boolean, streamKey?: string }   the key is only kept in memory
const live = act(({ live: on, streamKey }, id) => {
  if (!on) return camera.endLive(id);
  const key = String(streamKey || '').trim();
  if (key && !/^[\w\-?=&.%]+$/.test(key)) throw new Error('This does not look like a stream key. Paste only the key.');
  return camera.goLive(id, key);
});

module.exports = { organizations, tournaments, matches, status, link, command, live };
