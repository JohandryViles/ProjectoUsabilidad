import { api, apiBlob } from './client.js';

/**
 * Cliente de materias, tareas, entregas y calificaciones (docs/tareas-api.md).
 * Todas las páginas de tareas usan estas funciones, así se pueden sustituir por los
 * datos de ejemplo sin tocar las páginas.
 */
const enc = encodeURIComponent;

export const courseApi = {
  source: 'api',
  listMaterias: async () => (await api('/materias', { timeoutMs: 10_000 })).materias,
  getMateria: (id) => api(`/materias/${enc(id)}`, { timeoutMs: 10_000 }),
  createMateria: (body) => api('/materias', { method: 'POST', body }),
  gradebook: (id) => api(`/materias/${enc(id)}/calificaciones`),

  getTask: (id) => api(`/materials/${enc(id)}`, { timeoutMs: 10_000 }),
  listEntregas: async (materialId) =>
    (await api(`/materials/${enc(materialId)}/entregas`)).entregas,
  myEntrega: async (materialId) => (await api(`/materials/${enc(materialId)}/mi-entrega`)).entrega,
  myEntregas: async () => (await api('/mis-entregas')).entregas,

  /** Entrega o vuelve a entregar. Con archivo, primero guarda el texto y después lo sube. */
  async submit(materialId, { text, file }) {
    const saved = await api(
      `/materials/${enc(materialId)}/entregas${file && !text.trim() ? '?archivo=1' : ''}`,
      { method: 'POST', body: { text } },
    );
    if (!file) return saved;
    return api(`/entregas/${enc(saved.id)}/file`, { method: 'PUT', file, timeoutMs: 120_000 });
  },

  getEntrega: (id) => api(`/entregas/${enc(id)}`),
  /** Abre el archivo de una entrega: requiere sesión, así que se descarga como Blob. */
  async fileUrl(entrega) {
    return URL.createObjectURL(await apiBlob(`/entregas/${enc(entrega.id)}/file`));
  },
  suggestGrade: (id) => api(`/entregas/${enc(id)}/sugerencia`, { method: 'POST' }),
  saveGrade: (id, body) => api(`/entregas/${enc(id)}/calificacion`, { method: 'PUT', body }),
  returnEntrega: (id, feedback) =>
    api(`/entregas/${enc(id)}/devolver`, { method: 'POST', body: { feedback } }),

  listComments: (id) => api(`/entregas/${enc(id)}/comentarios`),
  addComment: (id, body) =>
    api(`/entregas/${enc(id)}/comentarios`, { method: 'POST', body: { body } }),
};
