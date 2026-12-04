import { useId } from 'react';
import { PAGE_HASH, taskHash } from '../../hooks/useNavigation.js';
import {
  DemoToggle,
  DueDate,
  LoadError,
  Loading,
  StatusBadge,
  useCourse,
  useLoad,
} from './shared.jsx';

const DAY = 24 * 60 * 60 * 1000;

/** Agrupa las tareas pendientes por cercanía de la fecha límite. */
export function groupPending(items, now = Date.now()) {
  const groups = [
    ['late', 'Atrasadas', []],
    ['week', 'Esta semana', []],
    ['later', 'Más adelante', []],
    ['undated', 'Sin fecha límite', []],
  ];
  const find = (key) => groups.find((g) => g[0] === key)[2];
  for (const item of items) {
    const due = item.task.dueAt ? new Date(item.task.dueAt).getTime() : null;
    if (due == null) find('undated').push(item);
    else if (due < now) find('late').push(item);
    else if (due - now <= 7 * DAY) find('week').push(item);
    else find('later').push(item);
  }
  for (const [, , list] of groups) {
    list.sort((a, b) => (a.task.dueAt ?? '').localeCompare(b.task.dueAt ?? ''));
  }
  return groups.filter(([, , list]) => list.length);
}

/**
 * Pendientes del estudiante: las tareas sin entregar o devueltas de todas sus materias,
 * de la más urgente a la menos.
 */
export function AgendaPage({ user, announce }) {
  const course = useCourse();
  const id = useId();
  const isTeacher = user?.rol === 'docente';
  const data = useLoad(async () => {
    const materias = await course.listMaterias();
    const details = await Promise.all(materias.map((m) => course.getMateria(m.id)));
    const entregas = isTeacher ? [] : await course.myEntregas();
    const items = details.flatMap(({ materia, materials }) =>
      materials
        .filter((m) => m.acceptsSubmissions)
        .map((task) => ({
          task,
          materia,
          entrega: entregas.find((e) => e.materialId === task.id) ?? null,
        })),
    );
    return items.filter((i) => !i.entrega || i.entrega.status === 'devuelta');
  }, [course, isTeacher]);

  if (isTeacher) {
    return (
      <div className="empty-state">
        <h2>Esta página es para estudiantes</h2>
        <p>Las entregas por calificar están en cada materia.</p>
        <a className="button primary" href={PAGE_HASH.subjects}>
          Ir a Materias
        </a>
      </div>
    );
  }

  return (
    <div className="course-page">
      <DemoToggle announce={announce} />
      {data.state === 'loading' && <Loading>Buscando tus tareas pendientes…</Loading>}
      {data.state === 'error' && <LoadError error={data.error} onRetry={data.reload} />}
      {data.state === 'ready' && !data.data.length && (
        <div className="empty-state">
          <h2>No tienes tareas pendientes</h2>
          <p>Cuando tu docente publique una tarea nueva, aparecerá aquí.</p>
        </div>
      )}
      {data.state === 'ready' &&
        groupPending(data.data).map(([key, label, list]) => (
          <section key={key} className="task-group" aria-labelledby={`${id}-${key}`}>
            <h2 id={`${id}-${key}`}>
              {label} ({list.length})
            </h2>
            <ul className="task-list">
              {list.map(({ task, materia, entrega }) => (
                <li key={task.id}>
                  <a href={taskHash(task.id)} className="task-link">
                    {task.title}
                  </a>
                  <span className={`subject-label color-${materia.color}`}>{materia.name}</span>
                  <StatusBadge entrega={entrega} task={task} />
                  <DueDate dueAt={task.dueAt} />
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
