// // Sends one camera to Facebook: mediasoup -> RTP on this computer -> FFmpeg -> RTMPS.
// const { spawn } = require('child_process');
// const dgram = require('dgram');
// const logger = require('../../utils/logger');
// const media = require('./media');

// const FFMPEG = () => process.env.FFMPEG_PATH || 'ffmpeg';
// const target = () => {
//   if (process.env.FB_OUTPUT) return process.env.FB_OUTPUT; // testing: a file or another RTMP server
//   const key = process.env.FB_STREAM_KEY?.trim();
//   return key ? `${process.env.FB_STREAM_URL || 'rtmps://live-api-s.facebook.com:443/rtmp/'}${key}` : null;
// };

// // an even port for RTP, the next one for RTCP, both free on this computer
// const bind = (port) => new Promise((resolve, reject) => {
//   const s = dgram.createSocket('udp4');
//   s.once('error', reject);
//   s.bind(port, '127.0.0.1', () => resolve(s));
// });
// async function freePorts() {
//   for (let i = 0; i < 50; i++) {
//     const port = 20000 + 2 * Math.floor(Math.random() * 5000);
//     const open = [];
//     try {
//       open.push(await bind(port), await bind(port + 1));
//       return [port, port + 1];
//     } catch { /* taken: try another pair */ } finally {
//       open.forEach((s) => s.close());
//     }
//   }
//   throw new Error('No free ports for FFmpeg');
// }

// // forward one producer (video or audio) to FFmpeg and describe it for FFmpeg's SDP input
// async function forward(router, producer) {
//   const transport = await router.createPlainTransport({
//     listenInfo: { protocol: 'udp', ip: '127.0.0.1' },
//     rtcpListenInfo: { protocol: 'udp', ip: '127.0.0.1' }, rtcpMux: false, comedia: false,
//   });
//   const [port, rtcpPort] = await freePorts();
//   await transport.connect({ ip: '127.0.0.1', port, rtcpPort });
//   const consumer = await transport.consume({ producerId: producer.id, rtpCapabilities: router.rtpCapabilities, paused: true });
//   const codec = consumer.rtpParameters.codecs[0];
//   const { payloadType: pt, clockRate, channels } = codec;
//   const name = codec.mimeType.split('/')[1];
//   const params = Object.entries(codec.parameters || {}).map(([k, v]) => `${k}=${v}`).join(';');
//   const sdp = [
//     `m=${consumer.kind} ${port} RTP/AVP ${pt}`,
//     `a=rtpmap:${pt} ${name}/${clockRate}${channels > 1 ? `/${channels}` : ''}`,
//     params && `a=fmtp:${pt} ${params}`,
//     `a=rtcp:${rtcpPort}`,
//   ].filter(Boolean).join('\n');
//   return { transport, consumer, sdp };
// }

// function ffmpegArgs(hasAudio, output) {
//   return [
//     '-hide_banner', '-loglevel', 'warning', '-nostats', '-progress', 'pipe:1',
//     '-protocol_whitelist', 'pipe,udp,rtp',
//     '-use_wallclock_as_timestamps', '1', // one shared clock keeps picture and sound together
//     '-thread_queue_size', '1024', '-analyzeduration', '3000000', '-probesize', '3000000',
//     '-f', 'sdp', '-i', 'pipe:0',
//     // Facebook expects sound: send silence when the phone has no microphone
//     ...(hasAudio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']),
//     '-map', '0:v:0', '-map', hasAudio ? '0:a:0' : '1:a:0',
//     // fixed 720p30 even when the phone lowers its resolution on a weak network; keyframe every 2s
//     '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30',
//     '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
//     '-b:v', '3000k', '-maxrate', '3000k', '-bufsize', '6000k', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
//     '-af', 'aresample=async=1000', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
//     '-f', 'flv', '-y', output,
//   ];
// }

// /* Starts FFmpeg for these producers. onState('starting' | 'live' | 'ended', message) */
// async function startBroadcast(producers, onState) {
//   const output = target();
//   if (!output) throw new Error('FB_STREAM_KEY is missing in the backend .env');
//   const router = await media.getRouter();
//   const inputs = [];
//   let proc;
//   let timers = [];
//   let stopped = false;
//   const cleanup = () => {
//     timers.forEach(clearTimeout);
//     inputs.forEach((i) => i.transport.close());
//   };
//   const hide = (text) => text.split(output).join('<stream url>');

//   try {
//     for (const kind of ['video', 'audio']) {
//       if (producers.has(kind)) inputs.push(await forward(router, producers.get(kind)));
//     }
//     proc = spawn(FFMPEG(), ffmpegArgs(producers.has('audio'), output), { windowsHide: true });
//   } catch (err) {
//     cleanup();
//     throw err;
//   }

//   onState('starting');
//   let lastLog = '';
//   proc.stderr.on('data', (d) => { lastLog = hide(String(d)).trim().slice(-500); logger.warn(`ffmpeg: ${lastLog}`); });
//   let live = false;
//   proc.stdout.on('data', (d) => {
//     if (!live && /frame=\s*[1-9]/.test(String(d))) { live = true; onState('live'); }
//   });
//   const ended = (message) => {
//     cleanup();
//     if (!stopped) { stopped = true; onState('ended', message); }
//   };
//   proc.on('error', (err) => ended(err.code === 'ENOENT' ? 'FFmpeg is not installed. Install it or set FFMPEG_PATH.' : err.message));
//   proc.on('close', (code) => ended(`FFmpeg stopped (code ${code}). See the backend log.`));
//   proc.stdin.on('error', () => {});
//   proc.stdin.end(['v=0', 'o=- 0 0 IN IP4 127.0.0.1', 's=camera', 'c=IN IP4 127.0.0.1', 't=0 0', ...inputs.map((i) => i.sdp), ''].join('\n'));

//   // give FFmpeg a moment to open its ports, then ask for keyframes until it has picture
//   const resume = () => inputs.forEach((i) => i.consumer.resume().catch(() => {}));
//   const keyframe = () => {
//     inputs.filter((i) => i.consumer.kind === 'video').forEach((i) => i.consumer.requestKeyFrame().catch(() => {}));
//     timers[1] = setTimeout(keyframe, live ? 5000 : 1000);
//   };
//   timers = [setTimeout(() => { resume(); keyframe(); }, 700)];

//   return {
//     stop() {
//       if (stopped) return;
//       stopped = true;
//       cleanup();
//       proc.kill('SIGINT');
//       setTimeout(() => proc.exitCode === null && proc.kill('SIGKILL'), 3000).unref();
//     },
//   };
// }

// module.exports = { startBroadcast };



// Sends one camera to Facebook: mediasoup -> RTP on this computer -> FFmpeg -> RTMPS.
const { spawn } = require('child_process');
const dgram = require('dgram');
const logger = require('../../utils/logger');
const media = require('./media');

const FFMPEG = () => process.env.FFMPEG_PATH || 'ffmpeg';
const target = () => {
  if (process.env.FB_OUTPUT) return process.env.FB_OUTPUT; // testing: a file or another RTMP server
  const key = process.env.FB_STREAM_KEY?.trim();
  return key ? `${process.env.FB_STREAM_URL || 'rtmps://live-api-s.facebook.com:443/rtmp/'}${key}` : null;
};

// an even port for RTP, the next one for RTCP, both free on this computer
const bind = (port) => new Promise((resolve, reject) => {
  const s = dgram.createSocket('udp4');
  s.once('error', reject);
  s.bind(port, '127.0.0.1', () => resolve(s));
});
async function freePorts() {
  for (let i = 0; i < 50; i++) {
    const port = 20000 + 2 * Math.floor(Math.random() * 5000);
    const open = [];
    try {
      open.push(await bind(port), await bind(port + 1));
      return [port, port + 1];
    } catch { /* taken: try another pair */ } finally {
      open.forEach((s) => s.close());
    }
  }
  throw new Error('No free ports for FFmpeg');
}

// forward one producer (video or audio) to FFmpeg and describe it for FFmpeg's SDP input
async function forward(router, producer) {
  const transport = await router.createPlainTransport({
    listenInfo: { protocol: 'udp', ip: '127.0.0.1' },
    rtcpListenInfo: { protocol: 'udp', ip: '127.0.0.1' }, rtcpMux: false, comedia: false,
  });
  const [port, rtcpPort] = await freePorts();
  await transport.connect({ ip: '127.0.0.1', port, rtcpPort });
  const consumer = await transport.consume({ producerId: producer.id, rtpCapabilities: router.rtpCapabilities, paused: true });
  const codec = consumer.rtpParameters.codecs[0];
  const { payloadType: pt, clockRate, channels } = codec;
  const name = codec.mimeType.split('/')[1];
  const params = Object.entries(codec.parameters || {}).map(([k, v]) => `${k}=${v}`).join(';');
  const sdp = [
    `m=${consumer.kind} ${port} RTP/AVP ${pt}`,
    `a=rtpmap:${pt} ${name}/${clockRate}${channels > 1 ? `/${channels}` : ''}`,
    params && `a=fmtp:${pt} ${params}`,
    `a=rtcp:${rtcpPort}`,
  ].filter(Boolean).join('\n');
  return { transport, consumer, sdp };
}

function ffmpegArgs(hasAudio, output) {
  return [
    '-hide_banner', '-loglevel', 'warning', '-nostats', '-progress', 'pipe:1',
    '-protocol_whitelist', 'pipe,udp,rtp',
    '-use_wallclock_as_timestamps', '1', // one shared clock keeps picture and sound together
    '-analyzeduration', '10000000', '-probesize', '10000000', // wait longer for the first full picture
    '-f', 'sdp', '-i', 'pipe:0',
    // Facebook expects sound: send silence when the phone has no microphone
    ...(hasAudio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']),
    '-map', '0:v:0', '-map', hasAudio ? '0:a:0' : '1:a:0',
    // fixed 720p30 even when the phone lowers its resolution on a weak network; keyframe every 2s
    '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
    '-b:v', '3000k', '-maxrate', '3000k', '-bufsize', '6000k', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
    '-af', 'aresample=async=1000', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
    '-f', 'flv', '-y', output,
  ];
}

/* Starts FFmpeg for these producers. onState('starting' | 'live' | 'ended', message) */
async function startBroadcast(producers, onState) {
  const output = target();
  if (!output) throw new Error('FB_STREAM_KEY is missing in the backend .env');
  const router = await media.getRouter();
  const inputs = [];
  let proc;
  let timers = [];
  let stopped = false;
  const cleanup = () => {
    timers.forEach(clearTimeout);
    inputs.forEach((i) => i.transport.close());
  };
  const hide = (text) => text.split(output).join('<stream url>');

  try {
    for (const kind of ['video', 'audio']) {
      if (producers.has(kind)) inputs.push(await forward(router, producers.get(kind)));
    }
    proc = spawn(FFMPEG(), ffmpegArgs(producers.has('audio'), output), { windowsHide: true });
  } catch (err) {
    cleanup();
    throw err;
  }

  onState('starting');
  let lastLog = '';
  proc.stderr.on('data', (d) => { lastLog = hide(String(d)).trim().slice(-500); logger.warn(`ffmpeg: ${lastLog}`); });
  let live = false;
  proc.stdout.on('data', (d) => {
    if (!live && /frame=\s*[1-9]/.test(String(d))) { live = true; onState('live'); }
  });
  const ended = (message) => {
    cleanup();
    if (!stopped) { stopped = true; onState('ended', message); }
  };
  proc.on('error', (err) => ended(err.code === 'ENOENT' ? 'FFmpeg is not installed. Install it or set FFMPEG_PATH.' : err.message));
  proc.on('close', (code) => ended(`FFmpeg stopped (code ${code}). See the backend log.`));
  proc.stdin.on('error', () => {});
  proc.stdin.end(['v=0', 'o=- 0 0 IN IP4 127.0.0.1', 's=camera', 'c=IN IP4 127.0.0.1', 't=0 0', ...inputs.map((i) => i.sdp), ''].join('\n'));

  // give FFmpeg a moment to open its ports, then ask for keyframes until it has picture
  const resume = () => inputs.forEach((i) => i.consumer.resume().catch(() => {}));
  const keyframe = () => {
    inputs.filter((i) => i.consumer.kind === 'video').forEach((i) => i.consumer.requestKeyFrame().catch(() => {}));
    timers[1] = setTimeout(keyframe, live ? 5000 : 500);
  };
  timers = [setTimeout(() => { resume(); keyframe(); }, 700)];

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      cleanup();
      proc.kill('SIGINT');
      setTimeout(() => proc.exitCode === null && proc.kill('SIGKILL'), 3000).unref();
    },
  };
}

module.exports = { startBroadcast };