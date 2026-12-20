const ApiError = require('../utils/apiError');

// Usage: validate(zodSchema) where the schema is z.object({ body, params, query }).
// The parsed (cleaned) values REPLACE the request values, so unknown keys such as
// `role: 'super_admin'` or `status: 'approved'` can never reach a controller.
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse({ body: req.body, params: req.params, query: req.query });
    if (!result.success) {
      return next(new ApiError(400, 'Validation failed', result.error.flatten()));
    }
    if (result.data.body) req.body = result.data.body;
    if (result.data.params) req.params = result.data.params;
    next();
  };
}

module.exports = validate;
