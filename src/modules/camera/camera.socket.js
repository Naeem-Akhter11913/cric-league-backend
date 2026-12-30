const { Match } = require('../../models');
const { readCameraToken } = require('../../utils/cameraLink');
const logger = require('../../utils/logger');
const media = require('./media');
const facebook = require('./facebook');

// matchId -> { socket, clientId, transport, producers: Map(kind -> producer), timer }
// Step 3 (FFmpeg -> Facebook) will read the producers from here.
const cameras = new Map();

const producersOf = (matchId) => () => cameras.get(matchId)?.producers || new Map();

// keepBroadcast: the phone only lost its connection and is expected back
function stopCamera(matchId, reason, keepBroadcast = false) {
  if (keepBroadcast) facebook.cameraLost(matchId); else facebook.stop(matchId);
  const cam = cameras.get(matchId);
  if (!cam) return;
  cameras.delete(matchId);
  clearInterval(cam.timer);
  cam.transport?.close();                       // also closes its producers
  if (reason) cam.socket.emit('cam:stopped', reason);
  logger.info(`Camera stopped for match ${matchId}`);
}

const checkLink = async (token) => {
  const link = readCameraToken(token);
  const match = link && (await Match.findById(link.m).select('+cameraKey status').lean());
  if (!match || match.cameraKey !== link.k || !['scheduled', 'toss_done', 'live', 'innings_break'].includes(match.status)) {
    throw new Error('This camera link no longer works. Ask the organizer for a new one.');
  }
  return String(match._id);
};

function registerCamera(socket) {
  let matchId;
  const mine = () => {
    const cam = cameras.get(matchId);
    if (!cam || cam.socket !== socket) throw new Error('Camera session ended. Tap Send video again.');
    return cam;
  };
  // every request is answered with { data } or { error }
  const on = (event, fn) =>
    socket.on(event, async (payload, ack) => {
      if (typeof ack !== 'function') return;
      try {
        ack({ data: await fn(payload || {}) });
      } catch (err) {
        logger.warn(`${event}: ${err.message}`);
        ack({ error: err.message });
      }
    });

  on('cam:join', async ({ token, clientId }) => {
    const id = await checkLink(token);
    const other = cameras.get(id);
    // the same phone reconnecting replaces its old session; a second phone is refused
    if (other && other.clientId !== clientId) throw new Error('Another phone is already live for this match.');
    const router = await media.getRouter();
    stopCamera(id, undefined, true);
    matchId = id;
    cameras.set(id, { socket, clientId, token, producers: new Map() });
    return { rtpCapabilities: router.rtpCapabilities };
  });

  on('cam:transport', async () => {
    const cam = mine();
    cam.transport?.close();
    cam.transport = await media.createTransport();
    const { id, iceParameters, iceCandidates, dtlsParameters } = cam.transport;
    return { id, iceParameters, iceCandidates, dtlsParameters };
  });

  on('cam:connect', async ({ dtlsParameters }) => {
    await mine().transport.connect({ dtlsParameters });
  });

  on('cam:produce', async ({ kind, rtpParameters }) => {
    const cam = mine();
    const producer = await cam.transport.produce({ kind, rtpParameters });
    cam.producers.set(kind, producer);
    if (kind === 'video') facebook.cameraBack(matchId, producersOf(matchId));

    // every 3s: tell the phone how much video is really arriving, and re-check the link
    cam.timer ||= setInterval(async () => {
      try {
        const video = cam.producers.get('video');
        const [stat] = video ? await video.getStats() : [];
        socket.emit('cam:status', {
          videoBytes: stat?.bytesReceived ?? stat?.byteCount ?? 0,
          videoKbps: Math.round((stat?.recvBitrate ?? stat?.bitrate ?? 0) / 1000),
          audio: cam.producers.has('audio'),
          facebook: facebook.status(matchId),
        });
        await checkLink(cam.token);
      } catch (err) {
        if (/link/.test(err.message)) stopCamera(matchId, err.message);
      }
    }, 3000);
    return { id: producer.id };
  });

  on('cam:facebook', async ({ live }) => {
    const cam = mine();
    if (!live) return facebook.stop(matchId);
    if (!cam.producers.has('video')) throw new Error('Wait until the server is receiving video.');
    facebook.start(matchId, producersOf(matchId));
  });

  on('cam:stop', async () => { mine(); stopCamera(matchId); });

  socket.on('disconnect', () => {
    if (cameras.get(matchId)?.socket === socket) stopCamera(matchId, undefined, true);
  });
}

module.exports = { registerCamera, stopCamera, cameras };
