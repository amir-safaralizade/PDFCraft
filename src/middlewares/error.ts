import type { ErrorRequestHandler } from 'express';
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if ([400, 413, 415].includes(error.status)) {
    res.status(error.status).json({
      error:
        error.status === 413
          ? 'Request too large'
          : error.status === 415
            ? 'Unsupported encoding'
            : 'Invalid request body',
    });
    return;
  }
  console.error(error.name);
  res.status(500).json({ error: 'Internal server error' });
};
