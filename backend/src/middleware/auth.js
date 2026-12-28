import { can } from '../config/permissions.js';
import { env } from '../config/env.js';
import { csrfTokenFor, resolveSession, safeEqual } from '../modules/auth/tokens.js';
import { forbidden } from '../utils/errors.js';

export async function authenticate(req, _res, next) {
  Object.assign(req, await resolveSession(req.cookies?.nc_at)); // sets req.user and req.session, or throws 401
  next();
}

// Signed double-submit token bound to the session, on top of SameSite cookies.
export function requireCsrf(req, _res, next) {
  if (!safeEqual(req.get('x-csrf-token') ?? '', csrfTokenFor(req.session._id))) {
    return next(forbidden('Your session could not be confirmed. Reload the page and try again.', 'CSRF_FAILED'));
  }
  next();
}

export const requirePermission = (permission) => (req, _res, next) =>
  next(can(req.user.role, permission) ? undefined : forbidden());

// Browsers attach Origin to cross-site writes; reject any origin we do not serve.
export function checkOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !env.CORS_ORIGINS.includes(origin)) {
    return next(forbidden('This origin is not allowed.', 'ORIGIN_REJECTED'));
  }
  next();
}
