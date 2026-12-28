// Declarative routes. Each entry states who may call it and what it accepts, so authorization,
// validation, response shape and the OpenAPI document can never drift apart.
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireCsrf, requirePermission } from '../middleware/auth.js';
import { limiter } from '../middleware/rateLimit.js';
import { Page } from '../repositories/base.js';
import { AppError } from './errors.js';

export const registry = [];

function validate(spec) {
  return (req, _res, next) => {
    const input = {};
    for (const part of ['params', 'query', 'body']) {
      if (!spec[part]) continue;
      const result = spec[part].safeParse(req[part] ?? {});
      if (!result.success) {
        const details = result.error.issues.map((i) => ({ field: i.path.join('.') || part, message: i.message }));
        return next(new AppError(422, 'VALIDATION_FAILED', details[0].message, details));
      }
      input[part] = result.data;
    }
    req.input = input; // handlers read only validated input
    next();
  };
}

export function defineRoutes(base, tag, routes) {
  const router = Router();
  for (const route of routes) {
    const access = [route.public, route.authenticated, route.permission].filter(Boolean).length;
    if (access !== 1) throw new Error(`${route.method} ${base}${route.path} must declare exactly one access rule`);
    const chain = [];
    if (route.limit) chain.push(limiter(`${base}${route.path}`, route.limit));
    if (!route.public) {
      chain.push(authenticate);
      if (route.method !== 'get') chain.push(requireCsrf);
      if (route.permission) chain.push(requirePermission(route.permission));
    }
    chain.push(validate(route));
    chain.push(async (req, res) => {
      const result = await route.handler(req, res);
      if (res.headersSent || res.writableEnded || route.raw) return;
      const status = route.status ?? 200;
      if (result instanceof Page) res.status(status).json({ success: true, data: result.data, meta: result.meta });
      else res.status(status).json({ success: true, data: result ?? null });
    });
    router[route.method](route.path, ...chain);
    registry.push({ base, tag, ...route });
  }
  return { base, router };
}

export function openApiDocument() {
  const paths = {};
  const json = (schema) => z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  for (const route of registry) {
    const path = `/api/v1${route.base}${route.path === '/' ? '' : route.path}`.replace(/:(\w+)/g, '{$1}');
    const parameters = [];
    for (const [where, part] of [['path', 'params'], ['query', 'query']]) {
      if (!route[part]) continue;
      const schema = json(route[part]);
      for (const [name, property] of Object.entries(schema.properties ?? {})) {
        parameters.push({ name, in: where, required: where === 'path' || (schema.required ?? []).includes(name), schema: property });
      }
    }
    (paths[path] ??= {})[route.method] = {
      tags: [route.tag],
      summary: route.summary,
      description: route.permission ? `Requires permission \`${route.permission}\`.` : route.public ? 'Public.' : 'Requires a session.',
      security: route.public ? [] : [{ session: [] }],
      ...(parameters.length && { parameters }),
      ...(route.body && { requestBody: { required: true, content: { 'application/json': { schema: json(route.body) } } } }),
      responses: { [route.status ?? 200]: { description: 'Success' }, 401: { description: 'Not signed in' }, 403: { description: 'Not permitted' }, 422: { description: 'Validation failed' } },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'NEO CITY API', version: '1.0.0', description: 'All city data is synthetic. State-changing calls need the `X-CSRF-Token` header, which must equal the `nc_csrf` cookie.' },
    servers: [{ url: '/' }],
    components: { securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'nc_at' } } },
    paths,
  };
}
