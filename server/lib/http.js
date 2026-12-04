import { firstIssue } from './schemas.js';

export function sendError(res, status, code, message, field) {
  res.status(status).json({ error: { code, message, ...(field ? { field } : {}) } });
}

/** Valida el cuerpo con Zod y responde 400 con el campo y la forma de corregirlo. */
export function validate(schema, body, res) {
  const parsed = schema.safeParse(body ?? {});
  if (parsed.success) return parsed.data;
  const { message, field } = firstIssue(parsed.error);
  sendError(res, 400, 'invalid_input', message, field);
  return null;
}

export function rateLimit({ windowMs = 60_000, max = 30 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const entry = hits.get(req.ip);
    if (!entry || now - entry.start > windowMs) {
      hits.set(req.ip, { start: now, count: 1 });
      return next();
    }
    if (++entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.start + windowMs - now) / 1000)));
      return sendError(
        res,
        429,
        'rate_limited',
        'Hiciste muchas solicitudes seguidas. Espera un minuto e inténtalo de nuevo.',
      );
    }
    next();
  };
}

export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export const isTeacher = (req) => req.user?.rol === 'docente';

/** Solo deja pasar a docentes: 401 sin sesión, 403 con otro rol. */
export function requireTeacher(req, res, next) {
  if (!req.user) {
    return sendError(res, 401, 'unauthenticated', 'Inicia sesión para usar esta función.');
  }
  if (!isTeacher(req)) {
    return sendError(res, 403, 'forbidden', 'Solo los docentes pueden usar esta función.');
  }
  next();
}

/** Deja pasar a cualquier cuenta con sesión: 401 sin sesión. */
export function requireUser(req, res, next) {
  if (!req.user) {
    return sendError(res, 401, 'unauthenticated', 'Inicia sesión para usar esta función.');
  }
  next();
}
