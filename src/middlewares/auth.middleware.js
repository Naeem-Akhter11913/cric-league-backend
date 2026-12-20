const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/apiError');
const catchAsync = require('../utils/catchAsync');

const authenticate = catchAsync(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication token missing');
  }

  let payload;
  try {
    payload = jwt.verify(header.split(' ')[1], env.jwt.accessSecret);
  } catch (err) {
    throw new ApiError(401, 'Invalid or expired token');
  }

  // keep both names: older controllers read req.user.id, some read req.user._id
  req.user = { id: String(payload.sub), _id: String(payload.sub), role: payload.role };
  next();
});

module.exports = authenticate;
