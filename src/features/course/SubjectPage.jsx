import { useId, useState } from 'react';
import { ArrowLeft, FilePlus2, Table2 } from '../../components/icons.jsx';
import { materialFormat } from '../../data/materials.js';
import {
  gradebookHash,
  materialHash,
  newTaskHash,
  PAGE_HASH,
  submissionsHash,
  taskHash,
} from '../../hooks/useNavigation.js';
import {
  DueDate,
  entregaStatus,
  formatScore,
  LoadError,
  Loading,
  StatusBadge,
  useCourse,
  useLoad,
} from './shared.jsx';

const byDue = (a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');

/** Una materia: sus tareas y sus materiales. Cada rol ve su resumen de las tareas. */
export function SubjectPage({ materiaId, user }) {
  const course = useCourse();
  const isTeacher = user?.rol === 'docente';
  const id = useId();
  const detail = useLoad(async () => {
    const { materia, materials } = await course.getMateria(materiaId);
    const tasks = materials.filter((m) => m.acceptsSubmissions).sort(byDue);
    const entregas = isTeacher
      ? Object.fromEntries(
          await Promise.all(tasks.map(async (t) => [t.id, await course.listEntregas(t.id)])),
        )
      : await course.myEntregas();
    return { materia, materials, tasks, entregas };
  }, [materiaId, course, isTeacher]);

  if (detail.state === 'loading') return <Loading>Cargando la materia…</Loading>;
  if (detail.state === 'error') return <LoadError error={detail.error} onRetry={detail.reload} />;

  const { materia, materials, tasks, entregas } = detail.data;
  const others = materials.filter((m) => !m.acceptsSubmissions);

  return (
    <article className="course-page" aria-labelledby={`${id}-title`}>
      <a className="back-link" href={PAGE_HASH.subjects}>
        <ArrowLeft size={16} /> Materias
      </a>
      <header className={`material-header subject-header color-${materia.color}`}>
        <h1 id={`${id}-title`} className="material-title">
          {materia.name}
        </h1>
        {materia.description && <p className="material-lead">{materia.description}</p>}
      </header>

      {isTeacher ? (
        <TeacherTasks tasks={tasks} entregas={entregas} materiaId={materia.id} />
      ) : (
        <StudentTabs tasks={tasks} entregas={entregas} materials={others} />
      )}

      {isTeacher && (
        <section className="material-section" aria-labelledby={`${id}-materials`}>
          <h2 id={`${id}-materials`}>Materiales</h2>
          <MaterialList materials={others} />
        </section>
      )}
    </article>
  );
}

function MaterialList({ materials }) {
  if (!materials.length) return <p className="field-hint">Esta materia aún no tiene materiales.</p>;
  return (
    <ul className="link-list">
      {materials.map((m) => {
        const format = materialFormat(m).label;
        return (
          <li key={m.id}>
            <a href={materialHash(m.id)}>{m.title}</a>
            <span className="field-hint">
              {/* «Video · Video» se lee como un error: el formato solo si añade algo. */}
              {format === m.kind ? m.kind : `${m.kind} · ${format}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function TeacherTasks({ tasks, entregas, materiaId }) {
  const id = useId();
  return (
    <section className="material-section first-section" aria-labelledby={`${id}-tasks`}>
      <div className="section-heading">
        <h2 id={`${id}-tasks`}>Tareas</h2>
        <div className="step-actions">
          <a className="button secondary" href={gradebookHash(materiaId)}>
            <Table2 size={16} /> Libro de calificaciones
          </a>
          <a className="button primary" href={newTaskHash(materiaId)}>
            <FilePlus2 size={16} /> Nueva tarea
          </a>
        </div>
      </div>
      {!tasks.length ? (
        <p className="field-hint">
          Esta materia todavía no tiene tareas. Crea una con «Nueva tarea»: escribe las
          instrucciones, la fecha de entrega y cómo se califica.
        </p>
      ) : (
        <table className="data-table">
          <caption className="sr-only">Tareas de la materia y estado de sus entregas</caption>
          <thead>
            <tr>
              <th scope="col">Tarea</th>
              <th scope="col">Fecha límite</th>
              <th scope="col">Entregas</th>
              <th scope="col">Por calificar</th>
              <th scope="col">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => {
              const list = entregas[task.id] ?? [];
              const toGrade = list.filter((e) => e.status === 'entregada').length;
              return (
                <tr key={task.id}>
                  <th scope="row">
                    <a href={materialHash(task.id)}>{task.title}</a>
                  </th>
                  <td>
                    <DueDate dueAt={task.dueAt} done />
                  </td>
                  <td>{list.length}</td>
                  <td className={toGrade ? 'stat-alert' : ''}>{toGrade}</td>
                  <td>
                    <a className="text-button" href={submissionsHash(task.id)}>
                      {toGrade ? 'Calificar' : 'Ver entregas'}
                      <span className="sr-only"> de «{task.title}»</span>
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

const STUDENT_TABS = [
  ['tasks', 'Tareas'],
  ['materials', 'Materiales'],
  ['grades', 'Calificaciones'],
];

function StudentTabs({ tasks, entregas, materials }) {
  const id = useId();
  const [tab, setTab] = useState('tasks');
  const mine = (task) => entregas.find((e) => e.materialId === task.id) ?? null;
  const groups = [
    [
      'Pendientes',
      tasks.filter((t) =>
        ['pendiente', 'atrasada', 'devuelta'].includes(entregaStatus(mine(t), t).id),
      ),
    ],
    [
      'Entregadas, esperando nota',
      tasks.filter((t) => ['entregada', 'tarde'].includes(entregaStatus(mine(t), t).id)),
    ],
    ['Calificadas', tasks.filter((t) => entregaStatus(mine(t), t).id === 'calificada')],
  ];
  const graded = tasks.filter((t) => mine(t)?.grade?.score != null);

  return (
    <div className="material-section first-section">
      <div className="tabs" role="tablist" aria-label="Secciones de la materia">
        {STUDENT_TABS.map(([key, label], i) => (
          <button
            key={key}
            id={`${id}-tab-${key}`}
            role="tab"
            type="button"
            aria-selected={tab === key}
            aria-controls={`${id}-panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
              if (!step) return;
              const next = STUDENT_TABS[(i + step + STUDENT_TABS.length) % STUDENT_TABS.length][0];
              setTab(next);
              document.getElementById(`${id}-tab-${next}`)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <section
        id={`${id}-panel-tasks`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-tasks`}
        hidden={tab !== 'tasks'}
        className="panel"
      >
        {!tasks.length && <p className="field-hint">Esta materia no tiene tareas.</p>}
        {groups.map(([label, list]) =>
          list.length ? (
            <div key={label} className="task-group">
              <h2>
                {label} ({list.length})
              </h2>
              <ul className="task-list">
                {list.map((task) => (
                  <li key={task.id}>
                    <a href={taskHash(task.id)} className="task-link">
                      {task.title}
                    </a>
                    <StatusBadge entrega={mine(task)} task={task} />
                    <DueDate dueAt={task.dueAt} done={Boolean(mine(task))} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </section>

      <section
        id={`${id}-panel-materials`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-materials`}
        hidden={tab !== 'materials'}
        className="panel"
      >
        <MaterialList materials={materials} />
      </section>

      <section
        id={`${id}-panel-grades`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-grades`}
        hidden={tab !== 'grades'}
        className="panel"
      >
        {!graded.length ? (
          <p className="field-hint">Todavía no tienes calificaciones en esta materia.</p>
        ) : (
          <table className="data-table">
            <caption className="sr-only">Tus calificaciones en esta materia</caption>
            <thead>
              <tr>
                <th scope="col">Tarea</th>
                <th scope="col">Nota</th>
              </tr>
            </thead>
            <tbody>
              {graded.map((task) => (
                <tr key={task.id}>
                  <th scope="row">
                    <a href={taskHash(task.id)}>{task.title}</a>
                  </th>
                  <td>
                    {formatScore(mine(task).grade.score)} / {formatScore(task.maxPoints)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
