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
  subjects: '#/materias',
  agenda: '#/pendientes',
  newTask: '#/nueva-tarea',
};

// Rutas con parámetro: #/material/<id>, #/material/<id>/estudiante y
// #/herramientas/<id> (asistente con el material ya elegido).
const PARAM_ROUTE = /^#\/(material|herramientas)\/([\w-]{1,64})(\/estudiante)?$/;

// Tareas y materias (docs/tareas-api.md): #/materia/<id>[/calificaciones],
// #/tarea/<id>[/entregas] y #/calificar/<entregaId>.
const COURSE_ROUTES = [
  [/^#\/materia\/([\w-]{1,64})$/, 'subject'],
  [/^#\/materia\/([\w-]{1,64})\/calificaciones$/, 'gradebook'],
  [/^#\/tarea\/([\w-]{1,64})$/, 'task'],
  [/^#\/tarea\/([\w-]{1,64})\/entregas$/, 'submissions'],
  [/^#\/calificar\/([\w-]{1,64})$/, 'grade'],
  // #/nueva-tarea/<materiaId>: la tarea nueva con su materia ya elegida.
  [/^#\/nueva-tarea\/([\w-]{1,64})$/, 'newTask'],
];

/** Páginas que solo ve un docente. */
export const TEACHER_PAGES = ['tools', 'newTask', 'submissions', 'grade', 'gradebook'];

/** Traduce el hash a `{ page, param, view }`. Las rutas desconocidas llevan al inicio. */
export function routeFromHash(hash) {
  for (const [pattern, page] of COURSE_ROUTES) {
    const found = pattern.exec(hash);
    if (found) return { page, param: found[1] };
  }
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

export const subjectHash = (id) => `#/materia/${id}`;
export const gradebookHash = (id) => `#/materia/${id}/calificaciones`;
export const taskHash = (id) => `#/tarea/${id}`;
export const submissionsHash = (id) => `#/tarea/${id}/entregas`;
export const gradeHash = (entregaId) => `#/calificar/${entregaId}`;
export const newTaskHash = (materiaId) =>
  materiaId ? `#/nueva-tarea/${materiaId}` : PAGE_HASH.newTask;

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
