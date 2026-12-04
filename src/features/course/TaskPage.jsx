import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ClipboardCheck,
  FileText,
  FileUp,
  Pencil,
  Send,
  Trash2,
} from '../../components/icons.jsx';
import { MATERIAL_FILE_TYPES, validateMaterialFile } from '../../data/materials.js';
import {
  materialHash,
  PAGE_HASH,
  subjectHash,
  submissionsHash,
} from '../../hooks/useNavigation.js';
import { ErrorMessage } from '../common.jsx';
import { MaterialViewer } from '../MaterialViewer.jsx';
import {
  CommentThread,
  DueDate,
  EntregaFile,
  formatDateTime,
  GradeCard,
  LoadError,
  Loading,
  RubricList,
  StatusBadge,
  useCourse,
  useLoad,
} from './shared.jsx';

/**
 * Una tarea. El estudiante lee la consigna, entrega texto o un archivo, ve su nota con
 * el desglose de la rúbrica cuando el docente la publica y conversa sobre ella.
 * El docente ve la consigna y el acceso a las entregas.
 */
export function TaskPage({ materialId, user, announce = () => {} }) {
  const course = useCourse();
  const isTeacher = user?.rol === 'docente';
  const id = useId();
  const data = useLoad(async () => {
    const task = await course.getTask(materialId);
    const entrega = !isTeacher && task.acceptsSubmissions ? await course.myEntrega(task.id) : null;
    return { task, entrega };
  }, [materialId, course, isTeacher]);

  if (data.state === 'loading') return <Loading>Cargando la tarea…</Loading>;
  if (data.state === 'error') return <LoadError error={data.error} onRetry={data.reload} />;

  const { task, entrega } = data.data;
  if (!task.acceptsSubmissions) {
    return (
      <div className="empty-state">
        <h2>Este material no es una tarea</h2>
        <p>No recibe entregas. Puedes leerlo en su página.</p>
        <a className="button primary" href={materialHash(task.id)}>
          Abrir el material
        </a>
      </div>
    );
  }

  return (
    <article className="course-page" aria-labelledby={`${id}-title`}>
      <a
        className="back-link"
        href={task.materiaId ? subjectHash(task.materiaId) : PAGE_HASH.subjects}
      >
        <ArrowLeft size={16} /> {task.subject}
      </a>
      <header className="material-header">
        <p className="material-meta">
          <span>{task.subject}</span>
          <span>Tarea</span>
        </p>
        <h1 id={`${id}-title`} className="material-title">
          {task.title}
        </h1>
        {task.description && <p className="material-lead">{task.description}</p>}
        <p className="grade-header-meta">
          {!isTeacher && <StatusBadge entrega={entrega} task={task} />}
          <DueDate dueAt={task.dueAt} done={Boolean(entrega)} />
        </p>
      </header>

      {isTeacher && (
        <div className="task-callout">
          <p>Así ven la consigna tus estudiantes.</p>
          <a className="button primary" href={submissionsHash(task.id)}>
            <ClipboardCheck size={16} /> Ver y calificar las entregas
          </a>
        </div>
      )}

      {!isTeacher && entrega?.grade && <GradeCard grade={entrega.grade} headingLevel={2} />}

      <section className="material-section first-section" aria-labelledby={`${id}-consigna`}>
        <h2 id={`${id}-consigna`}>Consigna</h2>
        <MaterialViewer material={task} headingLevel={3} />
        <p>
          <a className="text-button" href={materialHash(task.id)}>
            <BookOpen size={16} /> Ver los apoyos de estudio (resumen, glosario, pictogramas)
          </a>
        </p>
        <h3>Qué se evalúa</h3>
        <RubricList task={task} />
      </section>

      {!isTeacher && (
        <Submission
          task={task}
          entrega={entrega}
          announce={announce}
          onSubmitted={(saved) => data.setData({ task, entrega: saved })}
        />
      )}

      {!isTeacher && entrega && (
        <CommentThread entregaId={entrega.id} announce={announce} headingLevel={2} />
      )}
    </article>
  );
}

function Submission({ task, entrega, announce, onSubmitted }) {
  const course = useCourse();
  const id = useId();
  const canSubmit = !entrega || entrega.status !== 'calificada';
  const [editing, setEditing] = useState(!entrega || entrega.status === 'devuelta');
  const [text, setText] = useState(entrega?.text ?? '');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const headingRef = useRef(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current && !editing) headingRef.current?.focus();
  }, [editing]);

  function chooseFile(candidate) {
    if (!candidate) return;
    const problem = validateMaterialFile(candidate);
    setErrors((e) => ({ ...e, file: problem }));
    if (problem) return announce(problem);
    setFile(candidate);
    announce(`Archivo «${candidate.name}» listo para entregar.`);
  }

  async function submit(event) {
    event.preventDefault();
    if (!text.trim() && !file && !entrega?.file) {
      setErrors({ text: 'Escribe tu respuesta o adjunta un archivo antes de entregar.' });
      document.getElementById(`${id}-text`)?.focus();
      return;
    }
    setSending(true);
    setErrors({});
    try {
      const saved = await course.submit(task.id, { text, file });
      sent.current = true;
      setFile(null);
      setEditing(false);
      onSubmitted(saved);
      announce(
        saved.late
          ? 'Tarea entregada con retraso. Tu docente la verá igualmente.'
          : 'Tarea entregada. Tu docente la calificará pronto.',
      );
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="material-section submission" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} ref={headingRef} tabIndex={-1}>
        Tu entrega
      </h2>

      {entrega && !editing && (
        <div className="grade-answer">
          <p className="field-hint">
            {entrega.status === 'calificada' ? 'Entregada' : 'Enviada'} el{' '}
            {formatDateTime(entrega.submittedAt)}
            {entrega.late ? ', después de la fecha límite' : ''}.
          </p>
          {entrega.text ? (
            <p className="plain-text answer-text">{entrega.text}</p>
          ) : (
            <p className="field-hint">Sin texto.</p>
          )}
          <EntregaFile entrega={entrega} />
          {canSubmit && (
            <button type="button" className="button secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} /> Cambiar mi entrega
            </button>
          )}
          {!canSubmit && (
            <p className="field-hint">
              La tarea ya está calificada. Si tienes dudas, escríbelas en los comentarios.
            </p>
          )}
        </div>
      )}

      {canSubmit && editing && (
        <form className="submission-form" onSubmit={submit} noValidate>
          {entrega?.status === 'devuelta' && (
            <p className="preview-note">
              Tu docente te devolvió la tarea para corregirla. Lee sus indicaciones arriba y vuelve
              a entregarla.
            </p>
          )}
          <div className="field">
            <label htmlFor={`${id}-text`}>Tu respuesta</label>
            <p id={`${id}-text-hint`} className="field-hint">
              Escribe o dicta tu respuesta. No se tiene en cuenta la ortografía si la tarea no lo
              pide.
            </p>
            <textarea
              id={`${id}-text`}
              rows={8}
              maxLength={20000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={errors.text ? true : undefined}
              aria-describedby={[`${id}-text-hint`, errors.text ? `${id}-text-error` : '']
                .filter(Boolean)
                .join(' ')}
            />
            <ErrorMessage id={`${id}-text-error`}>{errors.text}</ErrorMessage>
          </div>

          <div className="field">
            <span className="field-label" id={`${id}-file-label`}>
              Archivo (opcional)
            </span>
            <p id={`${id}-file-hint`} className="field-hint">
              Una foto de tu trabajo o un PDF, de hasta 4 MB.
            </p>
            <label className="button secondary file-button">
              <FileUp size={16} /> {file || entrega?.file ? 'Cambiar archivo' : 'Adjuntar archivo'}
              <input
                className="sr-only"
                type="file"
                accept={MATERIAL_FILE_TYPES.join(',')}
                aria-describedby={`${id}-file-hint`}
                onChange={(e) => chooseFile(e.target.files[0])}
              />
            </label>
            {(file || entrega?.file) && (
              <p className="file-chip">
                <FileText size={18} />
                <strong>{file?.name ?? entrega.file.name}</strong>
                {file ? ' · se enviará al entregar' : ' · ya entregado'}
                {file && (
                  <button type="button" className="text-button" onClick={() => setFile(null)}>
                    <Trash2 size={16} /> Quitar
                  </button>
                )}
              </p>
            )}
            <ErrorMessage>{errors.file}</ErrorMessage>
          </div>

          <ErrorMessage>{errors.form}</ErrorMessage>
          <div className="step-actions">
            <button className="button primary" type="submit" disabled={sending}>
              <Send size={16} />{' '}
              {sending ? 'Entregando…' : entrega ? 'Volver a entregar' : 'Entregar tarea'}
            </button>
            {entrega && entrega.status !== 'devuelta' && (
              <button
                type="button"
                className="button secondary"
                disabled={sending}
                onClick={() => {
                  setText(entrega.text);
                  setFile(null);
                  setEditing(false);
                }}
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
