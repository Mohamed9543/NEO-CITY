export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}
export const badRequest = (message, details) => new AppError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Sign in to continue.', code = 'UNAUTHENTICATED') => new AppError(401, code, message);
export const forbidden = (message = 'Your role does not allow this action.', code = 'FORBIDDEN') => new AppError(403, code, message);
export const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (message, code = 'CONFLICT') => new AppError(409, code, message);
export const unavailable = (message, code = 'SERVICE_UNAVAILABLE') => new AppError(503, code, message);
