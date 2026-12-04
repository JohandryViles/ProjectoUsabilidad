import { useId, useState } from 'react';
import { ClipboardCheck, Plus } from '../../components/icons.jsx';
import { subjectHash } from '../../hooks/useNavigation.js';
import { ErrorMessage, TextField } from '../common.jsx';
import {
  DemoToggle,
  DueDate,
  formatScore,
  LoadError,
  Loading,
  MATERIA_COLORS,
  useCourse,
  useLoad,
} from './shared.jsx';

/**
 * Materias. El docente ve cuántas entregas esperan nota y el promedio; el estudiante,
 * sus tareas pendientes y la próxima fecha límite.
 */
export function SubjectsPage({ user, announce = () => {} }) {
  const course = useCourse();
  const isTeacher = user?.rol === 'docente';
  const list = useLoad(() => course.listMaterias(), [course]);
  const [creating, setCreating] = useState(false);

  if (list.state === 'loading') return <Loading>Cargando las materias…</Loading>;
  if (list.state === 'error') return <LoadError error={list.error} onRetry={list.reload} />;

  return (
    <div className="course-page">
      <DemoToggle announce={announce} />
      {isTeacher && (
        <div className="step-actions">
          <button
            type="button"
            className="button secondary"
            aria-expanded={creating}
            onClick={() => setCreating((v) => !v)}
          >
            <Plus size={16} /> {creating ? 'Cerrar' : 'Nueva materia'}
          </button>
        </div>
      )}
      {isTeacher && creating && (
        <NewMateriaForm
          onCreated={(materia) => {
            setCreating(false);
            list.reload();
            announce(`Materia «${materia.name}» creada.`);
          }}
        />
      )}
      {list.data.length === 0 ? (
        <div className="empty-state">
          <h2>Todavía no hay materias</h2>
          <p>
            {isTeacher
              ? 'Crea la primera con «Nueva materia».'
              : 'Tu docente aún no creó materias.'}
          </p>
        </div>
      ) : (
        <ul className="subject-grid" aria-label="Materias">
          {list.data.map((materia) => (
            <li key={materia.id} className={`subject-card color-${materia.color}`}>
              <h2 className="card-title">
                <a href={subjectHash(materia.id)}>{materia.name}</a>
              </h2>
              {materia.description && <p className="card-desc">{materia.description}</p>}
              <p className="card-meta">
                {materia.taskCount} {materia.taskCount === 1 ? 'tarea' : 'tareas'} ·{' '}
                {materia.materialCount} {materia.materialCount === 1 ? 'material' : 'materiales'}
              </p>
              {isTeacher ? (
                <p className="subject-stats">
                  <span className={materia.toGrade ? 'stat-alert' : ''}>
                    <ClipboardCheck size={15} />
                    {materia.toGrade ? `${materia.toGrade} por calificar` : 'Nada por calificar'}
                  </span>
                  <span>
                    Promedio:{' '}
                    {materia.average == null ? 'sin notas' : `${formatScore(materia.average)} / 10`}
                  </span>
                </p>
              ) : (
                <p className="subject-stats">
                  <span className={materia.pending ? 'stat-alert' : ''}>
                    {materia.pending
                      ? `${materia.pending} ${materia.pending === 1 ? 'tarea pendiente' : 'tareas pendientes'}`
                      : 'Nada pendiente'}
                  </span>
                  {materia.nextDueAt && <DueDate dueAt={materia.nextDueAt} />}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewMateriaForm({ onCreated }) {
  const course = useCourse();
  const id = useId();
  const [fields, setFields] = useState({ name: '', description: '', color: 'azul' });
  const [error, setError] = useState({});
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (fields.name.trim().length < 2) {
      setError({ name: 'Escribe el nombre de la materia (al menos 2 caracteres).' });
      document.getElementById(`${id}-name`)?.focus();
      return;
    }
    setSaving(true);
    setError({});
    try {
      onCreated(await course.createMateria({ ...fields, name: fields.name.trim() }));
    } catch (e) {
      setError(e.field === 'name' ? { name: e.message } : { form: e.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="teacher-panel" onSubmit={submit} noValidate aria-label="Nueva materia">
      <TextField
        id={`${id}-name`}
        label="Nombre de la materia"
        value={fields.name}
        onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
        error={error.name}
        maxLength={80}
        autoComplete="off"
      />
      <TextField
        label="Descripción breve (opcional)"
        value={fields.description}
        onChange={(e) => setFields((f) => ({ ...f, description: e.target.value }))}
        maxLength={400}
      />
      <fieldset className="choice-group">
        <legend>Color de la tarjeta</legend>
        <div className="segmented-choice">
          {MATERIA_COLORS.map(([value, label]) => (
            <label key={value} className={fields.color === value ? 'selected' : ''}>
              <input
                type="radio"
                name={`${id}-color`}
                value={value}
                checked={fields.color === value}
                onChange={() => setFields((f) => ({ ...f, color: value }))}
              />
              <span className={`color-dot color-${value}`} aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <ErrorMessage>{error.form}</ErrorMessage>
      <div className="step-actions">
        <button className="button primary" type="submit" disabled={saving}>
          {saving ? 'Creando…' : 'Crear materia'}
        </button>
      </div>
    </form>
  );
}
