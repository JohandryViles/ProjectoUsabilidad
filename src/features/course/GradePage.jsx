import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Save, Sparkles, Undo2 } from '../../components/icons.jsx';
import { gradeHash, submissionsHash } from '../../hooks/useNavigation.js';
import { AiDraftBadge, ApproveButton, ErrorMessage, TextField } from '../common.jsx';
import {
  CommentThread,
  DueDate,
  EntregaFile,
  formatDateTime,
  formatScore,
  LoadError,
  Loading,
  RubricList,
  StatusBadge,
  useCourse,
  useLoad,
} from './shared.jsx';

const toInput = (n) => (n == null ? '' : String(n));
const toNumber = (value) => {
  const text = String(value).trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN;
};

/** Formulario a partir de la nota guardada, la sugerencia de la IA o en blanco. */
function initialForm(task, entrega) {
  const base = entrega.grade?.score != null || entrega.grade?.feedback ? entrega.grade : null;
  const from = base ?? entrega.aiDraft ?? null;
  const rubric = task.rubric ?? [];
  return {
    score: toInput(from?.score),
    feedback: from?.feedback ?? '',
    criteria: rubric.map((item, i) => ({
      score: toInput(from?.criteria?.[i]?.score),
      comment: from?.criteria?.[i]?.comment ?? '',
    })),
    source: base ? (base.source ?? 'manual') : entrega.aiDraft ? 'ia' : 'manual',
    fromAi: !base && Boolean(entrega.aiDraft),
  };
}

/**
 * Calificar una entrega. La IA propone nota y retroalimentación en segundos; el docente
 * las edita y decide: guardar como borrador, publicar o devolver para corregir.
 */
export function GradePage({ entregaId, announce = () => {} }) {
  const course = useCourse();
  const data = useLoad(async () => {
    const { entrega, task } = await course.getEntrega(entregaId);
    const siblings = await course.listEntregas(task.id).catch(() => []);
    return { entrega, task, siblings };
  }, [entregaId, course]);

  if (data.state === 'loading') return <Loading>Cargando la entrega…</Loading>;
  if (data.state === 'error') return <LoadError error={data.error} onRetry={data.reload} />;
  return (
    <GradeForm
      key={data.data.entrega.updatedAt}
      {...data.data}
      announce={announce}
      onSaved={data.reload}
    />
  );
}

function GradeForm({ entrega, task, siblings, announce, onSaved }) {
  const course = useCourse();
  const id = useId();
  const rubric = task.rubric ?? [];
  const [form, setForm] = useState(() => initialForm(task, entrega));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const [aiSource, setAiSource] = useState(entrega.aiDraft?.source ?? null);
  const [returning, setReturning] = useState(false);
  const autoAsked = useRef(false);

  const total = rubric.length
    ? form.criteria.reduce((sum, c) => sum + (toNumber(c.score) || 0), 0)
    : toNumber(form.score);
  const next = siblings.find((e) => e.id !== entrega.id && e.status === 'entregada');
  const published = entrega.grade?.published && entrega.status === 'calificada';

  async function suggest() {
    setBusy('ai');
    setFormError('');
    try {
      const draft = await course.suggestGrade(entrega.id);
      setForm(initialForm(task, { ...entrega, grade: null, aiDraft: draft }));
      setAiSource(draft.source);
      announce(
        `La IA propone ${formatScore(draft.score)} de ${formatScore(task.maxPoints)}. Revísala antes de publicar.`,
      );
    } catch (e) {
      setFormError(e.message);
    } finally {
      setBusy('');
    }
  }

  // Con «la IA propone la nota», la sugerencia se pide sola al abrir una entrega sin nota.
  useEffect(() => {
    if (autoAsked.current) return;
    autoAsked.current = true;
    if (
      task.gradingMode === 'ia' &&
      entrega.status === 'entregada' &&
      !entrega.grade &&
      !entrega.aiDraft &&
      entrega.text?.trim()
    ) {
      suggest();
    }
    // Solo al abrir la entrega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function validate(publish) {
    const problems = {};
    if (rubric.length) {
      form.criteria.forEach((c, i) => {
        const n = toNumber(c.score);
        if (n == null && publish) problems[`criteria.${i}.score`] = 'Pon la nota de este criterio.';
        else if (Number.isNaN(n) || n < 0 || n > rubric[i].points) {
          problems[`criteria.${i}.score`] =
            `Escribe un número de 0 a ${formatScore(rubric[i].points)}.`;
        }
      });
    } else {
      const n = toNumber(form.score);
      if (n == null && publish) problems.score = 'Escribe la nota antes de publicar.';
      else if (Number.isNaN(n) || n < 0 || n > task.maxPoints) {
        problems.score = `Escribe un número de 0 a ${formatScore(task.maxPoints)}.`;
      }
    }
    return problems;
  }

  function focusFirst(problems) {
    const key = Object.keys(problems)[0];
    if (key) requestAnimationFrame(() => document.getElementById(`${id}-${key}`)?.focus());
  }

  async function save(publish) {
    const problems = validate(publish);
    setErrors(problems);
    setFormError('');
    if (Object.keys(problems).length) {
      announce('Revisa las notas marcadas.');
      focusFirst(problems);
      return;
    }
    setBusy(publish ? 'publish' : 'draft');
    try {
      await course.saveGrade(entrega.id, {
        score: rubric.length ? null : toNumber(form.score),
        feedback: form.feedback.trim(),
        criteria: rubric.map((item, i) => ({
          criterion: item.criterion,
          points: item.points,
          score: toNumber(form.criteria[i].score),
          comment: form.criteria[i].comment.trim(),
        })),
        source: form.source,
        publish,
      });
      announce(
        publish
          ? `Calificación publicada. ${entrega.studentName} ya puede verla y comentarla.`
          : 'Borrador guardado. El estudiante todavía no lo ve.',
      );
      onSaved();
    } catch (e) {
      if (e.field) {
        setErrors({ [e.field]: e.message });
        focusFirst({ [e.field]: e.message });
      } else setFormError(e.message);
    } finally {
      setBusy('');
    }
  }

  async function sendBack() {
    if (form.feedback.trim().length < 5) {
      setErrors({ feedback: 'Explica en el comentario qué debe corregir.' });
      focusFirst({ feedback: true });
      return;
    }
    setBusy('return');
    try {
      await course.returnEntrega(entrega.id, form.feedback.trim());
      announce(`Entrega devuelta a ${entrega.studentName} para que la corrija.`);
      setReturning(false);
      onSaved();
    } catch (e) {
      setFormError(e.message);
    } finally {
      setBusy('');
    }
  }

  const setCriterion = (i, key) => (e) => {
    const value = e.target.value;
    setForm((f) => ({
      ...f,
      fromAi: false,
      criteria: f.criteria.map((c, j) => (j === i ? { ...c, [key]: value } : c)),
    }));
  };

  return (
    <article className="course-page" aria-labelledby={`${id}-title`}>
      <a className="back-link" href={submissionsHash(task.id)}>
        <ArrowLeft size={16} /> Entregas de «{task.title}»
      </a>
      <header className="material-header">
        <p className="material-meta">
          <span>{task.subject}</span>
          <span>{task.title}</span>
        </p>
        <h1 id={`${id}-title`} className="material-title">
          {entrega.studentName}
        </h1>
        <p className="grade-header-meta">
          <StatusBadge entrega={entrega} task={task} />
          <span>Entregada el {formatDateTime(entrega.submittedAt)}</span>
          <DueDate dueAt={task.dueAt} done />
        </p>
      </header>

      <div className="grade-layout">
        <section className="grade-answer" aria-labelledby={`${id}-answer`}>
          <h2 id={`${id}-answer`}>Respuesta</h2>
          {entrega.text ? (
            <p className="plain-text answer-text">{entrega.text}</p>
          ) : (
            <p className="field-hint">El estudiante no escribió texto.</p>
          )}
          <EntregaFile entrega={entrega} />
          <details className="long-description">
            <summary>Consigna de la tarea</summary>
            <p className="plain-text">{task.body || 'Sin consigna escrita.'}</p>
            <RubricList task={task} />
          </details>
        </section>

        <section className="grade-form teacher-panel" aria-labelledby={`${id}-grade`}>
          <div className="section-heading">
            <h2 id={`${id}-grade`}>Calificación</h2>
            <button
              type="button"
              className="button secondary"
              disabled={Boolean(busy) || !entrega.text?.trim()}
              onClick={suggest}
            >
              <Sparkles size={16} />{' '}
              {busy === 'ai'
                ? 'La IA está calificando…'
                : entrega.aiDraft || aiSource
                  ? 'Pedir otra sugerencia'
                  : 'Sugerir con IA'}
            </button>
          </div>
          {busy === 'ai' && (
            <p role="status" className="field-hint">
              Leyendo la entrega y la rúbrica. Tarda unos segundos.
            </p>
          )}
          {!entrega.text?.trim() && (
            <p className="field-hint">
              La IA solo califica texto: esta entrega se califica a mano.
            </p>
          )}
          {form.fromAi && <AiDraftBadge source={aiSource} />}

          {rubric.length > 0 ? (
            <fieldset className="criteria-fieldset">
              <legend>Rúbrica</legend>
              {rubric.map((item, i) => {
                const error = errors[`criteria.${i}.score`];
                return (
                  <div key={item.criterion} className="criterion-row">
                    <div className="field score-field">
                      <label htmlFor={`${id}-criteria.${i}.score`}>
                        {item.criterion}{' '}
                        <span className="field-hint">(de 0 a {formatScore(item.points)})</span>
                      </label>
                      <input
                        id={`${id}-criteria.${i}.score`}
                        inputMode="decimal"
                        value={form.criteria[i].score}
                        onChange={setCriterion(i, 'score')}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? `${id}-criteria.${i}.error` : undefined}
                      />
                      <ErrorMessage id={`${id}-criteria.${i}.error`}>{error}</ErrorMessage>
                    </div>
                    <TextField
                      label={`Comentario sobre «${item.criterion}» (opcional)`}
                      value={form.criteria[i].comment}
                      onChange={setCriterion(i, 'comment')}
                      maxLength={500}
                    />
                  </div>
                );
              })}
              <p className="grade-total" aria-live="polite">
                Total: <strong>{formatScore(total)}</strong> de {formatScore(task.maxPoints)}
              </p>
            </fieldset>
          ) : (
            <TextField
              id={`${id}-score`}
              label={`Nota (de 0 a ${formatScore(task.maxPoints)})`}
              inputMode="decimal"
              value={form.score}
              onChange={(e) => setForm((f) => ({ ...f, score: e.target.value, fromAi: false }))}
              error={errors.score}
            />
          )}

          <TextField
            id={`${id}-feedback`}
            label="Comentario para el estudiante"
            hint="Empieza por lo que está bien y termina con una mejora concreta."
            multiline
            rows={5}
            maxLength={4000}
            value={form.feedback}
            onChange={(e) => setForm((f) => ({ ...f, feedback: e.target.value }))}
            error={errors.feedback}
          />

          <ErrorMessage>{formError}</ErrorMessage>
          <div className="step-actions">
            <ApproveButton
              label={published ? 'Actualizar calificación' : 'Publicar calificación'}
              question={`¿Publicar ${formatScore(total ?? 0)} de ${formatScore(task.maxPoints)} para ${entrega.studentName}?`}
              disabled={Boolean(busy)}
              onConfirm={() => save(true)}
            />
            {!published && (
              <button
                type="button"
                className="button secondary"
                disabled={Boolean(busy)}
                onClick={() => save(false)}
              >
                <Save size={16} /> {busy === 'draft' ? 'Guardando…' : 'Guardar borrador'}
              </button>
            )}
            {entrega.status !== 'devuelta' && !returning && (
              <button
                type="button"
                className="text-button"
                disabled={Boolean(busy)}
                onClick={() => setReturning(true)}
              >
                <Undo2 size={16} /> Devolver para corregir
              </button>
            )}
          </div>
          {returning && (
            <div className="confirm-row" role="group" aria-label="Confirmar devolución">
              <p>
                ¿Devolver la entrega a {entrega.studentName}? Verá tu comentario y podrá entregarla
                de nuevo.
              </p>
              <button
                type="button"
                className="button primary"
                autoFocus
                disabled={Boolean(busy)}
                onClick={sendBack}
              >
                {busy === 'return' ? 'Devolviendo…' : 'Sí, devolver'}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => setReturning(false)}
              >
                Cancelar
              </button>
            </div>
          )}
          {next && (
            <a className="text-button" href={gradeHash(next.id)}>
              Siguiente por calificar: {next.studentName} <ArrowRight size={16} />
            </a>
          )}
        </section>
      </div>

      <CommentThread entregaId={entrega.id} announce={announce} headingLevel={2} />
    </article>
  );
}
