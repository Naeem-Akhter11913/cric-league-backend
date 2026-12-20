const ApiError = require('../utils/apiError');

// Usage: authorize(ROLES.ORGANIZER)  or  authorize([ROLES.ORGANIZER, ROLES.TEAM])
function authorize(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Not authenticated'));
    if (allowed.length && !allowed.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to perform this action'));
    }
    next();
  };
}

module.exports = authorize;
