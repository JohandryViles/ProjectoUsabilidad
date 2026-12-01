import { useCallback, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { exampleMaterials } from '../data/materials.js';

const toListItem = ({ body, ...material }) => ({
  ...material,
  hasText: material.hasText ?? Boolean(body?.trim()),
});

/**
 * Lista de materiales de la biblioteca. Empieza con los ejemplos para que la
 * interfaz no espere a la red y se reemplaza con la respuesta del servidor.
 * `status`: 'loading' | 'ready' | 'offline'.
 */
export function useMaterials() {
  const [materials, setMaterials] = useState(exampleMaterials);
  const [status, setStatus] = useState('loading');
  const request = useRef(0);

  const reload = useCallback(async () => {
    const id = ++request.current;
    try {
      const data = await api('/materials', { timeoutMs: 8000 });
      if (id !== request.current) return;
      setMaterials(data.materials);
      setStatus('ready');
    } catch {
      if (id === request.current) setStatus('offline');
    }
  }, []);

  /** Inserta un material nuevo al principio o actualiza uno existente en su sitio. */
  const upsert = useCallback((material) => {
    const item = toListItem(material);
    setMaterials((list) =>
      list.some((m) => m.id === item.id)
        ? list.map((m) => (m.id === item.id ? item : m))
        : [item, ...list],
    );
  }, []);

  const remove = useCallback((id) => {
    setMaterials((list) => list.filter((m) => m.id !== id));
  }, []);

  return { materials, status, reload, upsert, remove };
}
