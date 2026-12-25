const { ApiError, ERROR_CODES } = require('../lib/errors');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const issue = result.error.issues[0];
      const message = issue ? issue.message : 'Validation failed';
      return next(new ApiError(400, ERROR_CODES.VALIDATION_ERROR, message));
    }
    req[source] = result.data;
    return next();
  };
}

module.exports = { validate };

