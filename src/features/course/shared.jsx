import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { courseApi } from '../../api/course.js';
import {
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Clock,
  FileText,
  FlaskConical,
  RotateCcw,
  MessageSquare,
  Send,
  Undo2,
} from '../../components/icons.jsx';
import { ErrorMessage } from '../common.jsx';

// --- Origen de los datos ---------------------------------------------------------
// Las páginas piden los datos a `useCourse()`. Por defecto es la API; el modo de
// ejemplo lo sustituye por datos locales con la misma interfaz.
export const CourseContext = createContext(courseApi);
export const useCourse = () => useContext(CourseContext);

/** Interruptor del modo «Datos de ejemplo» (lo provee App). */
export const DemoModeContext = createContext({
  enabled: false,
  setEnabled: () => {},
  reset: () => {},
});

/**
 * Activa los datos de ejemplo: las páginas de tareas funcionan sin servidor, con una
 * entrega en cada estado. Lo que se haga queda solo en este navegador.
 */
export function DemoToggle({ announce = () => {} }) {
  const { enabled, setEnabled, reset } = useContext(DemoModeContext);
  const id = useId();
  return (
    <div className={`demo-toggle ${enabled ? 'is-on' : ''}`}>
      <div className="switch-row">
        <FlaskConical size={20} />
        <div>
          <span id={`${id}-label`}>Datos de ejemplo</span>
          <p id={`${id}-description`}>
            {enabled
              ? 'Estás viendo tareas y entregas de ejemplo. Lo que hagas se guarda solo en este navegador.'
              : 'Prueba las tareas, las entregas y la calificación sin servidor.'}
          </p>
        </div>
        <button
          type="button"
          className="switch"
          role="switch"
          aria-checked={enabled}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-description`}
          onClick={() => {
            setEnabled(!enabled);
            announce(enabled ? 'Datos reales.' : 'Datos de ejemplo activados.');
          }}
        >
          <span />
        </button>
      </div>
      {enabled && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            reset();
            announce('Ejemplos restablecidos.');
          }}
        >
          <RotateCcw size={16} /> Restablecer los ejemplos
        </button>
      )}
    </div>
  );
}

/**
 * Carga datos de forma asíncrona. `state`: 'loading' | 'ready' | 'error'.
 * `reload()` vuelve a pedirlos sin perder los anteriores mientras llegan.
 */
export function useLoad(load, deps) {
  const [result, setResult] = useState({ state: 'loading', data: null, error: '' });
  const [version, setVersion] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    let active = true;
    loadRef
      .current()
      .then((data) => active && setResult({ state: 'ready', data, error: '' }))
      .catch(
        (error) =>
          active &&
          setResult((r) => ({
            state: r.data ? 'ready' : 'error',
            data: r.data,
            error: error?.message || 'No se pudieron cargar los datos.',
          })),
      );
    return () => {
      active = false;
    };
    // `deps` decide cuándo volver a cargar, como en useEffect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...result, reload, setData: (data) => setResult((r) => ({ ...r, data })) };
}

export function Loading({ children = 'Cargando…' }) {
  return <p role="status">{children}</p>;
}

export function LoadError({ error, onRetry }) {
  const demoMode = useContext(DemoModeContext);
  return (
    <div className="empty-state">
      <h2>No se pudo cargar</h2>
      <p>{error}</p>
      <div className="step-actions">
        {onRetry && (
          <button type="button" className="button primary" onClick={onRetry}>
            Intentar de nuevo
          </button>
        )}
        {!demoMode.enabled && (
          <button
            type="button"
            className="button secondary"
            onClick={() => demoMode.setEnabled(true)}
          >
            Usar datos de ejemplo
          </button>
        )}
      </div>
    </div>
  );
}

// --- Fechas y notas ----------------------------------------------------------------
const DAY = 24 * 60 * 60 * 1000;

export function formatDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** «en 3 días», «mañana», «hoy», «hace 2 días». */
export function relativeDays(iso, now = Date.now()) {
  const start = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const days = Math.round((start(iso) - start(now)) / DAY);
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  if (days === -1) return 'ayer';
  return days > 0 ? `en ${days} días` : `hace ${-days} días`;
}

export const formatScore = (n) =>
  n == null ? '—' : Number(n).toLocaleString('es', { maximumFractionDigits: 2 });

/** Fecha límite con texto relativo. Vencida se marca con icono y texto, no solo color. */
export function DueDate({ dueAt, done = false }) {
  if (!dueAt) return <span className="due-date">Sin fecha límite</span>;
  const past = new Date(dueAt).getTime() < Date.now();
  return (
    <span className={`due-date ${past && !done ? 'is-past' : ''}`}>
      <CalendarClock size={15} />
      {past ? 'Venció' : 'Vence'} el {formatDateTime(dueAt)} ({relativeDays(dueAt)})
    </span>
  );
}

// --- Estado de una entrega -------------------------------------------------------
/**
 * Estado que ve cada rol. El de la tarea sin entrega se calcula: «Pendiente» o
 * «Atrasada» si ya venció.
 */
export function entregaStatus(entrega, task) {
  if (!entrega) {
    const late = task?.dueAt && new Date(task.dueAt).getTime() < Date.now();
    return late
      ? { id: 'atrasada', label: 'Sin entregar, atrasada', icon: CircleAlert }
      : { id: 'pendiente', label: 'Pendiente', icon: CircleDashed };
  }
  if (entrega.status === 'calificada') {
    return { id: 'calificada', label: 'Calificada', icon: CircleCheck };
  }
  if (entrega.status === 'devuelta') {
    return { id: 'devuelta', label: 'Devuelta para corregir', icon: Undo2 };
  }
  return entrega.late
    ? { id: 'tarde', label: 'Entregada con retraso', icon: Clock }
    : { id: 'entregada', label: 'Entregada', icon: Send };
}

export function StatusBadge({ entrega, task }) {
  const status = entregaStatus(entrega, task);
  const Icon = status.icon;
  return (
    <span className={`status-badge status-${status.id}`}>
      <Icon size={14} /> {status.label}
    </span>
  );
}

// --- Calificación -------------------------------------------------------------------
/** Nota publicada: total, desglose de la rúbrica y retroalimentación. */
export function GradeCard({ grade, headingLevel = 3 }) {
  const H = `h${headingLevel}`;
  const id = useId();
  if (!grade) return null;
  return (
    <section className="grade-card" aria-labelledby={`${id}-grade`}>
      <H id={`${id}-grade`} className="grade-card-title">
        {grade.score == null ? 'Indicaciones del docente' : 'Calificación'}
      </H>
      {grade.score != null && (
        <p className="grade-score">
          <strong>{formatScore(grade.score)}</strong>
          <span> de {formatScore(grade.maxPoints)} puntos</span>
        </p>
      )}
      {grade.feedback && <p className="grade-feedback plain-text">{grade.feedback}</p>}
      {grade.criteria?.length > 0 && (
        <table className="data-table criteria-table">
          <caption className="sr-only">Nota por criterio de la rúbrica</caption>
          <thead>
            <tr>
              <th scope="col">Criterio</th>
              <th scope="col">Puntos</th>
              <th scope="col">Comentario</th>
            </tr>
          </thead>
          <tbody>
            {grade.criteria.map((c) => (
              <tr key={c.criterion}>
                <th scope="row">{c.criterion}</th>
                <td>
                  {formatScore(c.score)} / {formatScore(c.points)}
                </td>
                <td>{c.comment || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Rúbrica de una tarea, para que el estudiante sepa qué se evalúa. */
export function RubricList({ task }) {
  if (!task.rubric?.length) {
    return <p className="field-hint">Nota máxima: {formatScore(task.maxPoints)} puntos.</p>;
  }
  return (
    <ul className="rubric-list">
      {task.rubric.map((item) => (
        <li key={item.criterion}>
          <span>{item.criterion}</span>
          <span className="rubric-points">{formatScore(item.points)} pts</span>
        </li>
      ))}
    </ul>
  );
}

// --- Archivo de una entrega -------------------------------------------------------
/** El archivo requiere sesión: se descarga y se abre como enlace local. */
export function EntregaFile({ entrega }) {
  const course = useCourse();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  if (!entrega.file) return null;
  const isImage = entrega.file.type?.startsWith('image/');
  return (
    <div className="entrega-file">
      <p className="file-chip">
        <FileText size={18} /> <strong>{entrega.file.name}</strong>
      </p>
      {url ? (
        <>
          {isImage && (
            <img
              className="material-image"
              src={url}
              alt={`Archivo entregado: ${entrega.file.name}`}
            />
          )}
          <a className="button secondary" href={url} target="_blank" rel="noreferrer">
            Abrir el archivo en otra pestaña
          </a>
        </>
      ) : (
        <button
          type="button"
          className="button secondary"
          onClick={async () => {
            setError('');
            try {
              setUrl(await course.fileUrl(entrega));
            } catch (e) {
              setError(e.message || 'No se pudo abrir el archivo.');
            }
          }}
        >
          Ver el archivo
        </button>
      )}
      <ErrorMessage>{error}</ErrorMessage>
    </div>
  );
}

// --- Comentarios ----------------------------------------------------------------------
/**
 * Conversación sobre una entrega. Se abre cuando la nota está publicada (la API lo
 * indica en `open`). Los mensajes nuevos se anuncian a los lectores de pantalla.
 */
export function CommentThread({ entregaId, announce = () => {}, headingLevel = 3 }) {
  const course = useCourse();
  const id = useId();
  const H = `h${headingLevel}`;
  const thread = useLoad(() => course.listComments(entregaId), [entregaId, course]);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function send(event) {
    event.preventDefault();
    if (!body.trim()) {
      setError('Escribe el comentario antes de enviarlo.');
      document.getElementById(`${id}-body`)?.focus();
      return;
    }
    setSending(true);
    setError('');
    try {
      await course.addComment(entregaId, body.trim());
      setBody('');
      thread.reload();
      announce('Comentario enviado.');
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  const comments = thread.data?.comentarios ?? [];
  return (
    <section className="comment-thread" aria-labelledby={`${id}-title`}>
      <H id={`${id}-title`}>
        <MessageSquare size={18} /> Comentarios
      </H>
      {thread.state === 'loading' && <Loading>Cargando los comentarios…</Loading>}
      {thread.state === 'error' && <p role="alert">{thread.error}</p>}
      {thread.state === 'ready' && !thread.data.open && (
        <p className="field-hint">
          Los comentarios se abren cuando el docente publica la calificación.
        </p>
      )}
      {comments.length > 0 && (
        <ol className="comment-list">
          {comments.map((c) => (
            <li key={c.id} className={`comment is-${c.authorRol}`}>
              <p className="comment-meta">
                <strong>{c.authorName}</strong>
                <span>{c.authorRol === 'docente' ? 'Docente' : 'Estudiante'}</span>
                <span>{formatDateTime(c.createdAt)}</span>
              </p>
              <p className="plain-text">{c.body}</p>
            </li>
          ))}
        </ol>
      )}
      {thread.state === 'ready' && thread.data.open && (
        <form className="comment-form" onSubmit={send} noValidate>
          <div className="field">
            <label htmlFor={`${id}-body`}>
              {comments.length ? 'Responder' : 'Escribe un comentario'}
            </label>
            <textarea
              id={`${id}-body`}
              rows={3}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage>
          </div>
          <button className="button primary" type="submit" disabled={sending}>
            <Send size={16} /> {sending ? 'Enviando…' : 'Enviar comentario'}
          </button>
        </form>
      )}
    </section>
  );
}

export const MATERIA_COLORS = [
  ['azul', 'Azul'],
  ['verde', 'Verde'],
  ['ambar', 'Ámbar'],
  ['violeta', 'Violeta'],
  ['rojo', 'Rojo'],
];
