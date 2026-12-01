import { useCallback, useEffect, useState } from 'react';

export const PAGE_HASH = {
  home: '#/inicio',
  library: '#/biblioteca',
  saved: '#/guardados',
  tools: '#/herramientas',
  classroom: '#/clase',
  register: '#/registro',
  login: '#/ingresar',
  ia: '#/ia',
  accessibility: '#/accesibilidad',
};

// Rutas con parámetro: #/material/<id>, #/material/<id>/estudiante y
// #/herramientas/<id> (asistente con el material ya elegido).
const PARAM_ROUTE = /^#\/(material|herramientas)\/([\w-]{1,64})(\/estudiante)?$/;

/** Traduce el hash a `{ page, param, view }`. Las rutas desconocidas llevan al inicio. */
export function routeFromHash(hash) {
  const match = PARAM_ROUTE.exec(hash);
  if (match) {
    const page = match[1] === 'material' ? 'material' : 'tools';
    return {
      page,
      param: match[2],
      view: page === 'material' && match[3] ? 'student' : undefined,
    };
  }
  return { page: Object.keys(PAGE_HASH).find((key) => PAGE_HASH[key] === hash) ?? 'home' };
}

export function pageFromHash(hash) {
  return routeFromHash(hash).page;
}

export function materialHash(id, view) {
  return `#/material/${id}${view === 'student' ? '/estudiante' : ''}`;
}

export function prepareHash(id) {
  return id ? `#/herramientas/${id}` : PAGE_HASH.tools;
}

export function useNavigation(mainRef) {
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash));

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', PAGE_HASH.home);
    }
    function syncPage() {
      // The skip link moves focus without changing the current application view.
      if (window.location.hash === '#main') return;
      setRoute(routeFromHash(window.location.hash));
      requestAnimationFrame(() => {
        mainRef.current?.focus();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
    }
    window.addEventListener('hashchange', syncPage);
    window.addEventListener('popstate', syncPage);
    return () => {
      window.removeEventListener('hashchange', syncPage);
      window.removeEventListener('popstate', syncPage);
    };
  }, [mainRef]);

  /** Va a una página por su nombre (`'library'`) o a un hash completo (`'#/material/x'`). */
  const navigate = useCallback((next) => {
    const hash = next?.startsWith('#') ? next : PAGE_HASH[next];
    if (hash) window.location.hash = hash;
  }, []);

  return { ...route, navigate };
}
