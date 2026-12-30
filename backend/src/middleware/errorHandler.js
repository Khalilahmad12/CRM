export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  const statusCode =
    Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : err.name === 'MulterError'
        ? 400
        : 500;

  const message =
    statusCode === 500 && process.env.NODE_ENV === 'production'
      ? 'An internal server error occurred.'
      : err.message || 'Unexpected error';

  const errorPayload = {
    code: err.code || (err.name === 'MulterError' ? 'UPLOAD_ERROR' : 'SERVER_ERROR'),
    message,
  };
  if (err.details !== undefined) {
    errorPayload.details = err.details;
  }

  res.status(statusCode).json({
    ok: false,
    error: errorPayload,
  });
}
