// Remembers that a match should be on Facebook, so a short network drop does not end it for good.
const { startBroadcast } = require('./broadcast');
const logger = require('../../utils/logger');

const WAIT_FOR_CAMERA_MS = 60_000;
let session = null; // one stream key, so one match at a time: { matchId, state, message, job, tries, timers }

const status = (matchId) =>
  session?.matchId === matchId ? { state: session.state, message: session.message } : { state: 'off' };

function stop(matchId) {
  if (session?.matchId !== matchId) return;
  const s = session;
  session = null;
  clearTimeout(s.retry);
  clearTimeout(s.expire);
  s.job?.stop();
  logger.info(`Facebook broadcast stopped for match ${matchId}`);
}

async function run(s, getProducers) {
  if (session !== s || s.job || s.busy) return;
  s.busy = true;
  const generation = ++s.generation;
  const current = () => session === s && s.generation === generation;
  try {
    const job = await startBroadcast(getProducers(), (state, message) => {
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
      s.retry = setTimeout(() => run(s, getProducers), 3000);
    });
    if (current()) s.job = job; else job.stop();
  } catch (err) {
    if (current()) { s.state = 'error'; s.message = err.message; }
  } finally {
    s.busy = false;
  }
}

function start(matchId, getProducers) {
  if (session && session.matchId !== matchId && session.state !== 'error') {
    throw new Error('Another match is already on Facebook.');
  }
  if (session?.matchId === matchId && session.state !== 'error') return;
  if (session) stop(session.matchId);
  session = { matchId, state: 'starting', tries: 0, generation: 0 };
  run(session, getProducers);
}

// the phone dropped: end FFmpeg, but wait a while for it to come back
function cameraLost(matchId) {
  const s = session;
  if (s?.matchId !== matchId) return;
  s.generation++;
  clearTimeout(s.retry);
  s.job?.stop();
  s.job = null;
  s.state = 'starting';
  s.expire ||= setTimeout(() => stop(matchId), WAIT_FOR_CAMERA_MS);
}

// the phone is back: a few seconds for both picture and sound to arrive, then restart
function cameraBack(matchId, getProducers) {
  const s = session;
  if (s?.matchId !== matchId || !s.expire) return;
  clearTimeout(s.expire);
  s.expire = null;
  clearTimeout(s.retry);
  s.retry = setTimeout(() => run(s, getProducers), 2000);
}

module.exports = { start, stop, status, cameraLost, cameraBack };
