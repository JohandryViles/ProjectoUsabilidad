import { useId } from 'react';
import { Plus, Trash2 } from '../../components/icons.jsx';
import { ErrorMessage, TextField } from '../common.jsx';

/** Valor para <input type="datetime-local"> (hora local) a partir de ISO, y al revés. */
export function toLocalInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const number = (value) => Number(String(value).trim().replace(',', '.'));

export const EMPTY_TASK = {
  acceptsSubmissions: false,
  dueAt: '',
  maxPoints: '10',
  rubric: [],
  gradingMode: 'manual',
};

/** Estado del formulario a partir de un material guardado. */
export function taskFromMaterial(material) {
  if (!material) return { ...EMPTY_TASK };
  return {
    acceptsSubmissions: Boolean(material.acceptsSubmissions),
    dueAt: toLocalInput(material.dueAt),
    maxPoints: String(material.maxPoints ?? 10),
    rubric: (material.rubric ?? []).map((r) => ({
      criterion: r.criterion,
      points: String(r.points),
    })),
    gradingMode: material.gradingMode ?? 'manual',
  };
}

/** Campos para la API (docs/tareas-api.md). */
export function taskToBody(task) {
  return {
    acceptsSubmissions: task.acceptsSubmissions,
    dueAt: task.acceptsSubmissions ? fromLocalInput(task.dueAt) : null,
    maxPoints: number(task.maxPoints) || 10,
    rubric: task.acceptsSubmissions
      ? task.rubric
          .filter((r) => r.criterion.trim())
          .map((r) => ({ criterion: r.criterion.trim(), points: number(r.points) }))
      : [],
    gradingMode: task.gradingMode,
  };
}

/** Problemas del bloque «Tarea», con la clave del campo que los tiene. */
export function validateTask(task) {
  const problems = {};
  if (!task.acceptsSubmissions) return problems;
  if (task.dueAt && !fromLocalInput(task.dueAt)) problems.dueAt = 'La fecha no es válida.';
  if (!task.rubric.length) {
    const max = number(task.maxPoints);
    if (!(max > 0 && max <= 1000)) problems.maxPoints = 'Escribe una nota máxima entre 1 y 1000.';
  }
  task.rubric.forEach((r, i) => {
    if (r.criterion.trim().length < 2) problems[`rubric.${i}.criterion`] = 'Escribe el criterio.';
    const points = number(r.points);
    if (!(points > 0 && points <= 1000)) {
      problems[`rubric.${i}.points`] = 'Escribe los puntos (más de 0).';
    }
  });
  return problems;
}

/**
 * Bloque «Tarea» del paso 1, solo para actividades: si los estudiantes la entregan,
 * la fecha límite, la nota máxima o la rúbrica, y cómo se califica.
 * Con `fixed` (página «Nueva tarea») la entrega siempre está activa y no se pregunta.
 */
export function TaskFields({ task, onChange, errors = {}, ids = {}, fixed = false }) {
  const id = useId();
  const set = (key, value) => onChange({ ...task, [key]: value });
  const setCriterion = (i, key, value) =>
    set(
      'rubric',
      task.rubric.map((r, j) => (j === i ? { ...r, [key]: value } : r)),
    );
  const total = task.rubric.reduce((sum, r) => sum + (number(r.points) || 0), 0);

  return (
    <fieldset className="content-fieldset task-fieldset">
      <legend>{fixed ? 'Entrega y calificación' : 'Tarea'}</legend>
      {!fixed && (
        <label className="inline-check">
          <input
            type="checkbox"
            checked={task.acceptsSubmissions}
            onChange={(e) => set('acceptsSubmissions', e.target.checked)}
          />
          Los estudiantes entregan esta actividad
        </label>
      )}
      {!fixed && !task.acceptsSubmissions && (
        <p className="field-hint">
          Márcalo para recibir entregas, calificarlas y comentar con cada estudiante.
        </p>
      )}

      {task.acceptsSubmissions && (
        <>
          <div className="form-grid">
            <TextField
              id={ids.dueAt}
              label="Fecha límite (opcional)"
              hint="Las entregas posteriores se marcan «con retraso», pero se aceptan."
              type="datetime-local"
              value={task.dueAt}
              onChange={(e) => set('dueAt', e.target.value)}
              error={errors.dueAt}
            />
            <TextField
              id={ids.maxPoints}
              label="Nota máxima"
              hint={
                task.rubric.length
                  ? 'Con rúbrica, es la suma de sus criterios.'
                  : 'Por ejemplo, 10 o 100.'
              }
              inputMode="decimal"
              value={task.rubric.length ? String(total) : task.maxPoints}
              readOnly={task.rubric.length > 0}
              onChange={(e) => set('maxPoints', e.target.value)}
              error={errors.maxPoints}
            />
          </div>

          <div className="rubric-editor" role="group" aria-labelledby={`${id}-rubric`}>
            <p id={`${id}-rubric`} className="rubric-title">
              Rúbrica (opcional)
            </p>
            <p className="field-hint">
              Cada criterio con sus puntos. La IA y tú califican criterio por criterio, y el
              estudiante ve el desglose.
            </p>
            {task.rubric.map((r, i) => (
              <div key={i} className="rubric-row">
                <TextField
                  id={`${ids.rubric}-${i}-criterion`}
                  label={`Criterio ${i + 1}`}
                  value={r.criterion}
                  maxLength={200}
                  onChange={(e) => setCriterion(i, 'criterion', e.target.value)}
                  error={errors[`rubric.${i}.criterion`]}
                />
                <TextField
                  id={`${ids.rubric}-${i}-points`}
                  label={`Puntos del criterio ${i + 1}`}
                  inputMode="decimal"
                  value={r.points}
                  onChange={(e) => setCriterion(i, 'points', e.target.value)}
                  error={errors[`rubric.${i}.points`]}
                />
                <button
                  type="button"
                  className="text-button danger"
                  onClick={() =>
                    set(
                      'rubric',
                      task.rubric.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 size={16} /> Quitar<span className="sr-only"> el criterio {i + 1}</span>
                </button>
              </div>
            ))}
            {task.rubric.length < 10 && (
              <button
                type="button"
                className="button secondary"
                onClick={() => set('rubric', [...task.rubric, { criterion: '', points: '' }])}
              >
                <Plus size={16} /> Añadir criterio
              </button>
            )}
            <ErrorMessage>{errors.rubric}</ErrorMessage>
          </div>

          <fieldset className="choice-group">
            <legend>Cómo se califica</legend>
            <div className="segmented-choice">
              {[
                ['manual', 'Califico yo'],
                ['ia', 'La IA propone la nota y yo la reviso'],
              ].map(([value, label]) => (
                <label key={value} className={task.gradingMode === value ? 'selected' : ''}>
                  <input
                    type="radio"
                    name={`${id}-grading`}
                    value={value}
                    checked={task.gradingMode === value}
                    onChange={() => set('gradingMode', value)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="field-hint">
              {task.gradingMode === 'ia'
                ? 'Al abrir cada entrega, la IA propone en segundos la nota y un comentario. Nada llega al estudiante hasta que lo publiques.'
                : 'Siempre puedes pedir una sugerencia a la IA al calificar.'}
            </p>
          </fieldset>
        </>
      )}
    </fieldset>
  );
}
