// Lets a super admin watch a camera in Studio (WebRTC, receive only).
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const logger = require('../../utils/logger');
const media = require('./media');
const camera = require('./camera.socket');

function registerStudio(socket) {
  let matchId;
  let transport;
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

  on('studio:join', async ({ accessToken, id }) => {
    const user = jwt.verify(accessToken, env.jwt.accessSecret);
    if (user.role !== 'super_admin') throw new Error('Not allowed');
    matchId = String(id);
    return { rtpCapabilities: (await media.getRouter()).rtpCapabilities };
  });

  on('studio:transport', async () => {
    if (!matchId) throw new Error('Not allowed');
    transport?.close();
    transport = await media.createTransport();
    const { id, iceParameters, iceCandidates, dtlsParameters } = transport;
    return { id, iceParameters, iceCandidates, dtlsParameters };
  });

  on('studio:connect', async ({ dtlsParameters }) => {
    await transport.connect({ dtlsParameters });
  });

  on('studio:consume', async ({ rtpCapabilities }) => {
    const list = [];
    for (const producer of camera.producersFor(matchId).values()) {
      const consumer = await transport.consume({ producerId: producer.id, rtpCapabilities, paused: false });
      const { id, kind, rtpParameters } = consumer;
      list.push({ id, producerId: producer.id, kind, rtpParameters });
      if (kind === 'video') setTimeout(() => consumer.requestKeyFrame().catch(() => {}), 1000);
    }
    return list;
  });

  socket.on('disconnect', () => transport?.close());
}

module.exports = { registerStudio };
