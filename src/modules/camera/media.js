const os = require('os');
const mediasoup = require('mediasoup');
const logger = require('../../utils/logger');

const PORTS = { min: 40000, max: 40100 };          // open these (UDP + TCP) in the firewall
const CODECS = [
  { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
  { kind: 'video', mimeType: 'video/H264', clockRate: 90000, parameters: { 'packetization-mode': 1, 'profile-level-id': '42e01f', 'level-asymmetry-allowed': 1 } },
  { kind: 'video', mimeType: 'video/VP8', clockRate: 90000 }, // for browsers without H264
];

// The address phones send video to. Set MEDIA_ANNOUNCED_IP if the guess is wrong
// (PCs with VirtualBox / WSL / VPN adapters) and always on a cloud server (public IP).
const lanIp = () =>
  Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address || '127.0.0.1';
const announcedAddress = process.env.MEDIA_ANNOUNCED_IP || lanIp();

let routerPromise;
function getRouter() {
  routerPromise ||= (async () => {
    const worker = await mediasoup.createWorker({ logLevel: 'warn' });
    worker.on('died', () => {
      logger.error('mediasoup worker stopped; it will be restarted on the next camera');
      routerPromise = undefined;
    });
    logger.info(`Camera video is received on ${announcedAddress}, ports ${PORTS.min}-${PORTS.max}`);
    return worker.createRouter({ mediaCodecs: CODECS });
  })().catch((err) => { routerPromise = undefined; throw err; });
  return routerPromise;
}

async function createTransport() {
  const router = await getRouter();
  const listen = (protocol) => ({ protocol, ip: '0.0.0.0', announcedAddress, portRange: PORTS });
  return router.createWebRtcTransport({ listenInfos: [listen('udp'), listen('tcp')], enableUdp: true, enableTcp: true, preferUdp: true });
}

module.exports = { getRouter, createTransport };
