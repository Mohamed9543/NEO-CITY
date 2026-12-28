import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';

export const notFoundHandler = (req, _res, next) => next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}.`));

export function errorHandler(error, req, res, _next) {
  let known = error;
  if (!(error instanceof AppError)) {
    if (error.type === 'entity.parse.failed') known = new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
    else if (error.type === 'entity.too.large') known = new AppError(413, 'TOO_LARGE', 'The request body is too large.');
    else if (error.code === 11000) known = new AppError(409, 'DUPLICATE', 'That record already exists.');
    else if (error.name === 'ValidationError' || error.name === 'CastError') known = new AppError(422, 'VALIDATION_FAILED', 'The data is not valid.');
    else {
      (req.log ?? logger).error({ err: error }, 'unhandled error');
      known = new AppError(500, 'INTERNAL', 'Something went wrong on our side. Try again.');
    }
  }
  if (res.headersSent) return res.destroy();
  res.status(known.status).json({
    success: false,
    error: { code: known.code, message: known.message, ...(known.details && { details: known.details }) },
    requestId: req.id,
  });
}
