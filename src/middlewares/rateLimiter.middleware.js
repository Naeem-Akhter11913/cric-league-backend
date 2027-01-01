const rateLimit = require('express-rate-limit');

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300,
  // the Studio screen checks the broadcast every few seconds (the route still needs a login)
  skip: (req) => req.method === 'GET' && /^\/broadcast\/matches\/[a-f0-9]{24}$/i.test(req.path),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many auth attempts, please try again later.' },
});

// live-score pages poll every few seconds, so they get a roomier limit of their own
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500, // about 100 requests a minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please slow down.' },
});

module.exports = { apiLimiter, authLimiter, publicLimiter };