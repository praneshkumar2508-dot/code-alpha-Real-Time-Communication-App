import { env } from '../config/env.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'The requested API endpoint does not exist.'
    }
  });
}

export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  const code = err.code || (status === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR');
  const message =
    status === 500 && env.isProd
      ? 'An unexpected server error occurred.'
      : err.message || 'An unexpected error occurred.';

  if (status >= 500) {
    console.error('[VYRA Error]', err);
  }

  res.status(status).json({
    error: {
      code,
      message,
      ...(err.details ? { details: err.details } : {})
    }
  });
}
