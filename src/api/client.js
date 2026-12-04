import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccessToken, supabase } from './supabase.js';

export class ApiError extends Error {
  constructor(message, { status, code, field } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

const OFFLINE =
  'No se pudo conectar con el servidor de IncluAula. Comprueba que esté en marcha con «npm run dev».';

/**
 * Llama a la API. `body` viaja como JSON; `file` (un File) viaja en bruto con su tipo
 * y su nombre en X-File-Name, para subir archivos sin inflarlos en base64.
 */
export async function api(path, options = {}) {
  const res = await request(path, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw toApiError(res, data);
  return data;
}

/** Como `api`, pero devuelve el cuerpo como Blob (archivos que requieren sesión). */
export async function apiBlob(path, options = {}) {
  const res = await request(path, options);
  if (!res.ok) throw toApiError(res, await res.json().catch(() => null));
  return res.blob();
}

function toApiError(res, data) {
  return new ApiError(data?.error?.message ?? OFFLINE, {
    status: res.status,
    code: data?.error?.code,
    field: data?.error?.field,
  });
}

/**
 * Sin Supabase no hay cuentas reales: la API local acepta la cuenta de ejemplo con la
 * que se entró en el navegador para poder probar las tareas como estudiante.
 */
function demoUserHeader() {
  if (supabase) return null;
  try {
    const user = JSON.parse(localStorage.getItem('incluaula.auth_session') ?? 'null')?.user;
    if (!user?.id || !user?.rol) return null;
    return `${user.id}|${user.rol}|${encodeURIComponent(user.nombre ?? '')}`;
  } catch {
    return null;
  }
}

async function request(path, { method = 'GET', body, file, timeoutMs = 90_000 } = {}) {
  let res;
  const token = await getAccessToken();
  const demoUser = token ? null : demoUserHeader();
  const headers = {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(file ? { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(demoUser ? { 'X-Demo-User': demoUser } : {}),
  };
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: Object.keys(headers).length ? headers : undefined,
      body: file ?? (body ? JSON.stringify(body) : undefined),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new ApiError(
      error?.name === 'TimeoutError'
        ? 'El servidor tardó demasiado en responder. Intenta de nuevo.'
        : OFFLINE,
    );
  }
  return res;
}

export const fileUrl = (path) => `/api${path}`;

const adaptationsPath = (materialId) => `/materials/${encodeURIComponent(materialId)}/adaptations`;

/**
 * Guarda varios apoyos de un material en una sola petición, conservando los que ya
 * tenía el borrador. Con `status: 'approved'` esa versión pasa a ser la publicada.
 */
export async function saveAdaptations(materialId, fields, status) {
  // Con sesión de docente, la API devuelve también el borrador.
  const current = await api(adaptationsPath(materialId));
  const draft = { ...(current.draft ?? current.published) };
  delete draft.approvedAt;
  return api(adaptationsPath(materialId), {
    method: 'PUT',
    body: { ...draft, ...fields, status },
  });
}

/** Ejecuta una llamada a la API y expone su estado de carga y su error en texto. */
export function useApiAction(fn) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const run = useCallback(async (...args) => {
    setLoading(true);
    setError('');
    try {
      return await fnRef.current(...args);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ocurrió un error inesperado.');
      return undefined;
    } finally {
      setLoading(false);
    }
  }, []);
  return { run, loading, error, setError };
}

export function useApiMode() {
  const [mode, setMode] = useState('checking');
  useEffect(() => {
    let active = true;
    api('/health', { timeoutMs: 5000 })
      .then((data) => active && setMode(data.mode))
      .catch(() => active && setMode('offline'));
    return () => {
      active = false;
    };
  }, []);
  return mode;
}
