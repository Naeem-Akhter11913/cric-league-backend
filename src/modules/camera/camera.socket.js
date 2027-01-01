const { Match } = require('../../models');
const { readCameraToken } = require('../../utils/cameraLink');
const logger = require('../../utils/logger');
const media = require('./media');
const facebook = require('./facebook');

const cameras = new Map();  // video: matchId -> { socket, clientId, token, transport, producers, timer, kbps }
const controls = new Map(); // the open camera page, which takes Studio's commands: matchId -> { socket, clientId, token, state }

const producersOf = (matchId) => () => cameras.get(matchId)?.producers || new Map();

// keepBroadcast: the video only stopped for now and is expected back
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

// the link was reset: throw the old camera out completely
function disconnect(matchId, reason) {
  controls.get(matchId)?.socket.emit('cam:stopped', reason);
  controls.delete(matchId);
  stopCamera(matchId, reason);
}

const checkLink = async (token) => {
  const link = readCameraToken(token);
  const match = link && (await Match.findById(link.m).select('+cameraKey status').lean());
  if (!match || match.cameraKey !== link.k || !['scheduled', 'toss_done', 'live', 'innings_break'].includes(match.status)) {
    throw new Error('This camera link no longer works. Ask for a new one.');
  }
  return String(match._id);
};

const BUSY = 'Another phone is already using this camera link.';

function registerCamera(socket) {
  let matchId;
  let controlId;
  const mine = () => {
    const cam = cameras.get(matchId);
    if (!cam || cam.socket !== socket) throw new Error('Camera session ended.');
    return cam;
  };
  // every request is answered with { data } or { error }
  const on = (event, fn) =>
    socket.on(event, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        reply({ data: await fn(payload || {}) });
      } catch (err) {
        logger.warn(`${event}: ${err.message}`);
        reply({ error: err.message });
      }
    });

  on('cam:control', async ({ token, clientId }) => {
    const id = await checkLink(token);
    const other = controls.get(id);
    if (other && other.clientId !== clientId) throw new Error(BUSY);
    controlId = id;
    controls.set(id, { socket, clientId, token, state: other?.state || {} });
  });

  on('cam:state', async ({ cameraOn, muted, facing }) => {
    const control = controls.get(controlId);
    if (control?.socket === socket) control.state = { cameraOn: !!cameraOn, muted: !!muted, facing: String(facing || '') };
  });

  on('cam:join', async ({ token, clientId }) => {
    const id = await checkLink(token);
    const other = cameras.get(id);
    // the same phone reconnecting replaces its old session; a second phone is refused
    if (other && other.clientId !== clientId) throw new Error(BUSY);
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
        cam.kbps = Math.round((stat?.recvBitrate ?? stat?.bitrate ?? 0) / 1000);
        socket.emit('cam:status', {
          videoBytes: stat?.bytesReceived ?? stat?.byteCount ?? 0,
          videoKbps: cam.kbps,
          audio: cam.producers.has('audio'),
          facebook: facebook.status(matchId),
        });
        await checkLink(cam.token);
      } catch (err) {
        if (/link/.test(err.message)) disconnect(matchId, err.message);
      }
    }, 3000);
    return { id: producer.id };
  });

  // Facebook is controlled from Studio, so it is not ended here
  on('cam:stop', async () => { mine(); stopCamera(matchId, undefined, true); });

  socket.on('disconnect', () => {
    if (controls.get(controlId)?.socket === socket) controls.delete(controlId);
    if (cameras.get(matchId)?.socket === socket) stopCamera(matchId, undefined, true);
  });
}

// what Studio shows
function statusOf(matchId) {
  const cam = cameras.get(matchId);
  const control = controls.get(matchId);
  return {
    camera: {
      open: Boolean(control),                       // is the link open on a phone
      ...control?.state,
      connected: Boolean(cam?.producers.has('video')),
      producerId: cam?.producers.get('video')?.id || null,
      kbps: cam?.kbps || 0,
      audio: Boolean(cam?.producers.has('audio')),
    },
    facebook: facebook.status(matchId),
  };
}

const COMMANDS = ['start', 'stop', 'mute', 'unmute', 'flip'];
function sendCommand(matchId, action) {
  if (!COMMANDS.includes(action)) throw new Error('Unknown command');
  const control = controls.get(matchId);
  if (!control) throw new Error('The camera link is not open on any phone.');
  control.socket.emit('cam:command', action);
}

function goLive(matchId, streamKey) {
  if (!cameras.get(matchId)?.producers.has('video')) throw new Error('The camera is not sending video yet.');
  facebook.start(matchId, producersOf(matchId), streamKey);
}

module.exports = {
  registerCamera, statusOf, sendCommand, goLive, disconnect,
  endLive: (matchId) => facebook.stop(matchId),
  producersFor: (matchId) => producersOf(matchId)(),
};
