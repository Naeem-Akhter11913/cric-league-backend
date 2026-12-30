const jwt = require('jsonwebtoken');
const env = require('../config/env');

// A camera link lets someone film ONE match without an account. It is signed with its own
// secret, so it can never be used as a login token on the rest of the API.
const secret = () => `${env.jwt.accessSecret}:camera`;

const signCameraToken = (match) => {
  const dayAfterStart = Math.floor(new Date(match.scheduledAt).getTime() / 1000) + 24 * 3600;
  const dayFromNow = Math.floor(Date.now() / 1000) + 24 * 3600;
  return jwt.sign(
    { m: String(match._id), k: match.cameraKey, exp: Math.max(dayAfterStart, dayFromNow) },
    secret()
  );
};

// returns { m: matchId, k: cameraKey }, or null when the link is bad or expired
const readCameraToken = (token) => {
  try {
    return jwt.verify(token, secret());
  } catch {
    return null;
  }
};

module.exports = { signCameraToken, readCameraToken };
