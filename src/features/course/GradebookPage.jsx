import { useId } from 'react';
import { ArrowLeft, Download } from '../../components/icons.jsx';
import { gradeHash, subjectHash } from '../../hooks/useNavigation.js';
import { formatScore, LoadError, Loading, useCourse, useLoad } from './shared.jsx';

const CELL_LABEL = {
  entregada: 'Sin calificar',
  devuelta: 'Devuelta',
};

/** Texto de una celda: la nota publicada, «borrador» o el estado de la entrega. */
function cellText(cell) {
  if (!cell) return 'Sin entrega';
  if (cell.status === 'calificada' && cell.score != null) return formatScore(cell.score);
  if (cell.score != null && !cell.published) return `${formatScore(cell.score)} (borrador)`;
  return CELL_LABEL[cell.status] ?? '—';
}

const BOM = String.fromCharCode(0xfeff);

/** CSV con separador «;» y BOM, para que Excel en español lo abra con tildes y columnas. */
export function gradebookCsv({ tasks, students }) {
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const header = [
    'Estudiante',
    ...tasks.map((t) => `${t.title} (/${t.maxPoints})`),
    'Promedio /10',
  ];
  const rows = students.map((s) => [
    s.name,
    ...tasks.map((t) => {
      const cell = s.cells[t.id];
      return cell?.published && cell.score != null ? formatScore(cell.score) : cellText(cell);
    }),
    s.average == null ? '' : formatScore(s.average),
  ]);
  return `${BOM}${[header, ...rows].map((row) => row.map(quote).join(';')).join('\r\n')}`;
}

/** Libro de calificaciones de una materia: estudiantes × tareas, con promedio. */
export function GradebookPage({ materiaId }) {
  const course = useCourse();
  const id = useId();
  const book = useLoad(() => course.gradebook(materiaId), [materiaId, course]);

  if (book.state === 'loading') return <Loading>Cargando las calificaciones…</Loading>;
  if (book.state === 'error') return <LoadError error={book.error} onRetry={book.reload} />;

  const { materia, tasks, students } = book.data;

  function download() {
    const blob = new Blob([gradebookCsv(book.data)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `calificaciones-${materia.id}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <article className="course-page" aria-labelledby={`${id}-title`}>
      <a className="back-link" href={subjectHash(materia.id)}>
        <ArrowLeft size={16} /> {materia.name}
      </a>
      <div className="section-heading">
        <h1 id={`${id}-title`} className="material-title">
          Calificaciones de {materia.name}
        </h1>
        {students.length > 0 && (
          <button type="button" className="button secondary" onClick={download}>
            <Download size={16} /> Descargar CSV
          </button>
        )}
      </div>
      <p className="field-hint">
        El promedio es sobre 10 y solo cuenta las notas publicadas. Pulsa una nota para abrir la
        entrega.
      </p>
      {!tasks.length || !students.length ? (
        <div className="empty-state">
          <h2>Todavía no hay notas</h2>
          <p>
            {tasks.length
              ? 'Cuando los estudiantes entreguen sus tareas, aparecerán aquí.'
              : 'Esta materia no tiene tareas con entregas.'}
          </p>
        </div>
      ) : (
        <div className="table-scroll" role="region" aria-labelledby={`${id}-title`} tabIndex={0}>
          <table className="data-table gradebook">
            <caption className="sr-only">
              Notas de cada estudiante en las tareas de {materia.name}
            </caption>
            <thead>
              <tr>
                <th scope="col">Estudiante</th>
                {tasks.map((t) => (
                  <th scope="col" key={t.id}>
                    {t.title} <span className="field-hint">/{formatScore(t.maxPoints)}</span>
                  </th>
                ))}
                <th scope="col">Promedio /10</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <th scope="row">{s.name}</th>
                  {tasks.map((t) => {
                    const cell = s.cells[t.id];
                    return (
                      <td key={t.id} className={cell?.late ? 'is-late' : undefined}>
                        {cell ? (
                          <a href={gradeHash(cell.entregaId)}>
                            {cellText(cell)}
                            {cell.late && <span className="sr-only"> (con retraso)</span>}
                          </a>
                        ) : (
                          cellText(cell)
                        )}
                      </td>
                    );
                  })}
                  <td>
                    <strong>{s.average == null ? '—' : formatScore(s.average)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
