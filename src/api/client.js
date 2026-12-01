import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccessToken } from './supabase.js';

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
export async function api(path, { method = 'GET', body, file, timeoutMs = 90_000 } = {}) {
  let res;
  const token = await getAccessToken();
  const headers = {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(file ? { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(data?.error?.message ?? OFFLINE, {
      status: res.status,
      code: data?.error?.code,
      field: data?.error?.field,
    });
  }
  return data;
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
