// Remembers which matches should be on Facebook, so a short network drop does not end them for good.
const { startBroadcast, outputFor } = require('./broadcast');
const logger = require('../../utils/logger');

const WAIT_FOR_CAMERA_MS = 60_000;
const sessions = new Map(); // matchId -> { output, state, message, job, tries, ... }

const status = (matchId) => {
  const s = sessions.get(matchId);
  return s ? { state: s.state, message: s.message } : { state: 'off' };
};

function stop(matchId) {
  const s = sessions.get(matchId);
  if (!s) return;
  sessions.delete(matchId);
  clearTimeout(s.retry);
  clearTimeout(s.expire);
  s.job?.stop();
  logger.info(`Facebook broadcast stopped for match ${matchId}`);
}

async function run(matchId, s, getProducers) {
  const alive = () => sessions.get(matchId) === s;
  if (!alive() || s.job || s.busy) return;
  s.busy = true;
  const generation = ++s.generation;
  const current = () => alive() && s.generation === generation;
  try {
    const job = await startBroadcast(getProducers(), s.output, (state, message) => {
      if (!current()) return;
      if (state !== 'ended') {
        s.state = state;
        s.message = undefined;
        if (state === 'live') s.tries = 0;
        return;
      }
      s.job = null;
      s.message = message;
      if (++s.tries > 5) { s.state = 'error'; return; }
      s.state = 'starting';
      s.retry = setTimeout(() => run(matchId, s, getProducers), 3000);
    });
    if (current()) s.job = job; else job.stop();
  } catch (err) {
    if (current()) { s.state = 'error'; s.message = err.message; }
  } finally {
    s.busy = false;
  }
}

function start(matchId, getProducers, streamKey) {
  const existing = sessions.get(matchId);
  if (existing && existing.state !== 'error') return;
  if (existing) stop(matchId);
  const output = outputFor(streamKey);
  if (!output) throw new Error('Enter the Facebook stream key.');
  if ([...sessions.values()].some((s) => s.output === output && s.state !== 'error')) {
    throw new Error('Another match is already live with this stream key.');
  }
  const s = { output, state: 'starting', tries: 0, generation: 0 };
  sessions.set(matchId, s);
  run(matchId, s, getProducers);
}

// the video stopped: end FFmpeg, but wait a while for it to come back
function cameraLost(matchId) {
  const s = sessions.get(matchId);
  if (!s) return;
  s.generation++;
  clearTimeout(s.retry);
  s.job?.stop();
  s.job = null;
  s.state = 'starting';
  s.expire ||= setTimeout(() => stop(matchId), WAIT_FOR_CAMERA_MS);
}

// video is back: a few seconds for both picture and sound to arrive, then restart
function cameraBack(matchId, getProducers) {
  const s = sessions.get(matchId);
  if (!s?.expire) return;
  clearTimeout(s.expire);
  s.expire = null;
  clearTimeout(s.retry);
  s.retry = setTimeout(() => run(matchId, s, getProducers), 2000);
}

module.exports = { start, stop, status, cameraLost, cameraBack };
