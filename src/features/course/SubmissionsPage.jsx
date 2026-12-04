import { useId, useState } from 'react';
import { ArrowLeft, Sparkles } from '../../components/icons.jsx';
import { gradeHash, materialHash, subjectHash } from '../../hooks/useNavigation.js';
import { ErrorMessage } from '../common.jsx';
import {
  DueDate,
  entregaStatus,
  formatDateTime,
  formatScore,
  LoadError,
  Loading,
  RubricList,
  StatusBadge,
  useCourse,
  useLoad,
} from './shared.jsx';

const FILTERS = [
  ['all', 'Todas'],
  ['toGrade', 'Por calificar'],
  ['graded', 'Calificadas'],
  ['returned', 'Devueltas'],
  ['late', 'Con retraso'],
];

const matches = (filter, entrega) =>
  filter === 'all' ||
  (filter === 'toGrade' && entrega.status === 'entregada') ||
  (filter === 'graded' && entrega.status === 'calificada') ||
  (filter === 'returned' && entrega.status === 'devuelta') ||
  (filter === 'late' && entrega.late);

/** Entregas de una tarea (docente): estado, nota y acceso a calificar. */
export function SubmissionsPage({ materialId, announce = () => {} }) {
  const course = useCourse();
  const id = useId();
  const [filter, setFilter] = useState('all');
  const [progress, setProgress] = useState(null);
  const [bulkError, setBulkError] = useState('');
  const data = useLoad(async () => {
    const [task, entregas] = await Promise.all([
      course.getTask(materialId),
      course.listEntregas(materialId),
    ]);
    return { task, entregas };
  }, [materialId, course]);

  if (data.state === 'loading') return <Loading>Cargando las entregas…</Loading>;
  if (data.state === 'error') return <LoadError error={data.error} onRetry={data.reload} />;

  const { task, entregas } = data.data;
  const visible = entregas.filter((e) => matches(filter, e));
  const pendingAi = entregas.filter(
    (e) => e.status === 'entregada' && !e.aiDraft && e.text?.trim(),
  );

  /** Pide la sugerencia de la IA para cada entrega sin nota, una tras otra. */
  async function suggestAll() {
    setBulkError('');
    let done = 0;
    setProgress({ done, total: pendingAi.length });
    for (const entrega of pendingAi) {
      try {
        await course.suggestGrade(entrega.id);
      } catch (e) {
        setBulkError(e.message);
        break;
      }
      done += 1;
      setProgress({ done, total: pendingAi.length });
    }
    setProgress(null);
    data.reload();
    announce(
      `${done} ${done === 1 ? 'sugerencia lista' : 'sugerencias listas'}. Revísalas antes de publicar.`,
    );
  }

  return (
    <article className="course-page" aria-labelledby={`${id}-title`}>
      <a
        className="back-link"
        href={task.materiaId ? subjectHash(task.materiaId) : materialHash(task.id)}
      >
        <ArrowLeft size={16} /> {task.subject}
      </a>
      <header className="material-header">
        <p className="material-meta">
          <span>{task.subject}</span>
          <span>Tarea</span>
        </p>
        <h1 id={`${id}-title`} className="material-title">
          Entregas: {task.title}
        </h1>
        <p>
          <DueDate dueAt={task.dueAt} done />
        </p>
      </header>

      <details className="long-description">
        <summary>Consigna y rúbrica</summary>
        <p className="plain-text">{task.body || 'Sin consigna escrita.'}</p>
        <RubricList task={task} />
        <p className="field-hint">
          Calificación:{' '}
          {task.gradingMode === 'ia' ? 'la IA propone la nota y tú la revisas' : 'manual'}.
        </p>
      </details>

      <div className="library-controls">
        <div className="filter-group" role="group" aria-label="Filtrar entregas">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              className={filter === key ? 'selected' : ''}
              onClick={() => setFilter(key)}
            >
              {label} ({entregas.filter((e) => matches(key, e)).length})
            </button>
          ))}
        </div>
        {pendingAi.length > 0 && (
          <button
            type="button"
            className="button secondary"
            disabled={Boolean(progress)}
            onClick={suggestAll}
          >
            <Sparkles size={16} />{' '}
            {progress
              ? `Calificando con IA… ${progress.done} de ${progress.total}`
              : `Sugerir nota con IA (${pendingAi.length})`}
          </button>
        )}
      </div>
      <ErrorMessage>{bulkError}</ErrorMessage>
      <p className="result-count" role="status">
        {visible.length} {visible.length === 1 ? 'entrega' : 'entregas'}
      </p>

      {!entregas.length ? (
        <div className="empty-state">
          <h2>Todavía no hay entregas</h2>
          <p>Cuando un estudiante entregue la tarea, aparecerá aquí.</p>
        </div>
      ) : (
        <table className="data-table">
          <caption className="sr-only">Entregas de «{task.title}»</caption>
          <thead>
            <tr>
              <th scope="col">Estudiante</th>
              <th scope="col">Estado</th>
              <th scope="col">Entregada</th>
              <th scope="col">Nota</th>
              <th scope="col">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((entrega) => {
              const status = entregaStatus(entrega, task);
              return (
                <tr key={entrega.id}>
                  <th scope="row">{entrega.studentName}</th>
                  <td>
                    <StatusBadge entrega={entrega} task={task} />
                  </td>
                  <td>{formatDateTime(entrega.submittedAt)}</td>
                  <td>
                    {entrega.grade?.score != null
                      ? `${formatScore(entrega.grade.score)} / ${formatScore(task.maxPoints)}${
                          entrega.grade.published ? '' : ' (borrador)'
                        }`
                      : entrega.aiDraft
                        ? `IA: ${formatScore(entrega.aiDraft.score)} (sin revisar)`
                        : '—'}
                  </td>
                  <td>
                    <a className="text-button" href={gradeHash(entrega.id)}>
                      {['entregada', 'tarde'].includes(status.id) ? 'Calificar' : 'Ver'}
                      <span className="sr-only"> la entrega de {entrega.studentName}</span>
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </article>
  );
}
