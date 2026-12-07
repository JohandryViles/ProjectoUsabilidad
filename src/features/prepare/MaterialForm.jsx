import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { FileText, FileUp, ImageIcon, Trash2, Wand2 } from '../../components/icons.jsx';
import {
  isAudioUrl,
  MATERIAL_FILE_TYPES,
  MATERIAL_KINDS,
  validateMaterialFile,
} from '../../data/materials.js';
import { AiDraftBadge, ErrorMessage, TextField } from '../common.jsx';
import { describeImage } from '../images.js';
import { courseApi } from '../../api/course.js';
import { taskFromMaterial, TaskFields, taskToBody, validateTask } from './TaskFields.jsx';

const EMPTY = {
  title: '',
  subject: '',
  kind: 'Lectura',
  description: '',
  body: '',
  videoUrl: '',
  fileAlt: '',
  fileDescription: '',
};

const isWebUrl = (value) => {
  // Los audios de ejemplo viven en el propio sitio (/media/…).
  if (/^\/media\/[\w.-]+$/.test(value)) return true;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

const formatSize = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * Datos y contenido de un material. Crea uno nuevo (POST y, si hay archivo, PUT del
 * archivo) o edita uno existente. Valida al enviar, no mientras se escribe; cada
 * error aparece bajo su campo y el foco va al primero (WCAG 3.3.1 y 3.3.3).
 *
 * Con `taskMode` crea una tarea: el tipo queda en «Actividad», la entrega viene
 * marcada y el texto se presenta como las instrucciones para los estudiantes.
 */
export function MaterialForm({
  material,
  subjects = [],
  submitLabel,
  onSaved,
  onCancel,
  announce,
  taskMode = false,
  initialMateriaId = '',
}) {
  const id = useId();
  const ids = {
    title: `${id}-title`,
    subject: `${id}-subject`,
    content: `${id}-file`,
    file: `${id}-file`,
    videoUrl: `${id}-video`,
    fileAlt: `${id}-alt`,
    body: `${id}-body`,
    materiaId: `${id}-materia`,
    dueAt: `${id}-due`,
    maxPoints: `${id}-max`,
    rubric: `${id}-rubric`,
  };
  const [fields, setFields] = useState(() =>
    material ? pick(material) : { ...EMPTY, kind: taskMode ? 'Actividad' : EMPTY.kind },
  );
  const [task, setTask] = useState(() => ({
    ...taskFromMaterial(material),
    ...(taskMode && !material ? { acceptsSubmissions: true } : {}),
  }));
  const [materiaId, setMateriaId] = useState(material?.materiaId ?? initialMateriaId ?? '');
  const [materias, setMaterias] = useState([]);
  const [kindTouched, setKindTouched] = useState(Boolean(material) || taskMode);
  const [current, setCurrent] = useState(material ?? null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [describing, setDescribing] = useState(false);
  const [altSource, setAltSource] = useState(null);
  const fileInput = useRef(null);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  // Las materias agrupan materiales y tareas. Sin servidor, el campo no aparece.
  useEffect(() => {
    let active = true;
    courseApi
      .listMaterias()
      .then((list) => {
        if (!active) return;
        const usable = list.filter((m) => m.id !== 'sin-materia');
        setMaterias(usable);
        // Desde una materia («Nueva tarea»), la asignatura se rellena con su nombre.
        const preset = usable.find((m) => m.id === initialMateriaId);
        if (preset) setFields((f) => (f.subject.trim() ? f : { ...f, subject: preset.name }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialMateriaId]);

  const existingFile = current?.file ?? null;
  const fileType = file?.type ?? existingFile?.type ?? '';
  const isImage = fileType.startsWith('image/');

  const set = (key) => (event) => {
    const value = event.target.value;
    setFields((f) => {
      const next = { ...f, [key]: value };
      // Un enlace convierte el material en «Video» o «Audio» si el docente no eligió otro tipo.
      if (key === 'videoUrl' && !kindTouched) {
        next.kind = !value.trim() ? 'Lectura' : isAudioUrl(value.trim()) ? 'Audio' : 'Video';
      }
      return next;
    });
  };

  function chooseFile(candidate) {
    if (!candidate) return;
    const problem = validateMaterialFile(candidate);
    setErrors((e) => ({ ...e, file: problem, content: '' }));
    if (problem) {
      announce(problem);
      return;
    }
    setFile(candidate);
    setAltSource(null);
    setPreview(candidate.type.startsWith('image/') ? URL.createObjectURL(candidate) : '');
    announce(`Archivo «${candidate.name}» listo para subir.`);
  }

  function removeFile() {
    setFile(null);
    setPreview('');
    if (fileInput.current) fileInput.current.value = '';
    announce('Archivo quitado.');
  }

  async function suggestAlt() {
    setDescribing(true);
    setErrors((e) => ({ ...e, fileAlt: '' }));
    try {
      const result = await describeImage(file, `${fields.title} · ${fields.subject}`.trim());
      setFields((f) => ({
        ...f,
        fileAlt: result.short.slice(0, 300),
        fileDescription: [result.long, ...(result.dataPoints ?? [])].filter(Boolean).join('\n'),
      }));
      setAltSource(result.source);
      announce('Descripción propuesta. Revísala antes de guardar.');
    } catch (error) {
      setErrors((e) => ({ ...e, fileAlt: error.message || 'No se pudo describir la imagen.' }));
    } finally {
      setDescribing(false);
    }
  }

  function validate() {
    const problems = {};
    if (fields.title.trim().length < 3)
      problems.title = 'Escribe un título de al menos 3 caracteres.';
    if (fields.subject.trim().length < 2) problems.subject = 'Escribe la asignatura.';
    if (errors.file) problems.file = errors.file;
    if (!file && !existingFile && !fields.videoUrl.trim() && !fields.body.trim()) {
      problems.content = taskMode
        ? 'Escribe las instrucciones de la tarea o añade un archivo de apoyo.'
        : 'Añade un archivo, un enlace de video o audio, o el texto de la clase.';
    }
    if (fields.videoUrl.trim() && !isWebUrl(fields.videoUrl.trim())) {
      problems.videoUrl = 'Pega un enlace completo, que empiece por https://.';
    }
    if (isImage && !fields.fileAlt.trim()) {
      problems.fileAlt = 'Describe la imagen en una frase para quien no puede verla.';
    }
    if (fields.kind === 'Actividad') Object.assign(problems, validateTask(task));
    return problems;
  }

  function focusField(key) {
    const match = /^rubric\.(\d+)\.(criterion|points)$/.exec(key ?? '');
    const target = match ? `${ids.rubric}-${match[1]}-${match[2]}` : ids[key];
    requestAnimationFrame(() => document.getElementById(target)?.focus());
  }

  async function submit(event) {
    event.preventDefault();
    const problems = validate();
    const keys = Object.keys(problems).filter((k) => problems[k]);
    setErrors(problems);
    setFormError('');
    if (keys.length) {
      announce(
        keys.length === 1 ? 'Hay un campo por revisar.' : `Hay ${keys.length} campos por revisar.`,
      );
      focusField(
        ['title', 'subject', 'file', 'content', 'fileAlt', 'videoUrl', 'dueAt', 'maxPoints'].find(
          (k) => problems[k],
        ) ?? keys[0],
      );
      return;
    }
    setSaving(true);
    let saved = current;
    try {
      const body = {
        ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.trim()])),
        materiaId: materiaId || null,
        ...taskToBody(fields.kind === 'Actividad' ? task : { ...task, acceptsSubmissions: false }),
      };
      saved = current
        ? await api(`/materials/${encodeURIComponent(current.id)}`, { method: 'PUT', body })
        : await api('/materials', { method: 'POST', body });
      setCurrent(saved);
      if (file) {
        saved = await api(`/materials/${encodeURIComponent(saved.id)}/file`, {
          method: 'PUT',
          file,
          timeoutMs: 120_000,
        });
        setCurrent(saved);
        setFile(null);
      }
      onSaved(saved);
    } catch (error) {
      if (error.field && (ids[error.field] || error.field.startsWith('rubric.'))) {
        setErrors({ [error.field]: error.message });
        focusField(error.field);
      } else if (saved && file) {
        // El material ya existe; solo falta el archivo. Al reenviar se reintenta la subida.
        onSaved(saved, { partial: true });
        setFormError(
          `El material se guardó sin el archivo. ${error.message} Pulsa el botón otra vez para reintentar la subida.`,
        );
      } else {
        setFormError(error.message);
      }
    } finally {
      setSaving(false);
    }
  }

  const contentError = errors.content || errors.file;

  // En una tarea, las instrucciones van primero; en un material, el texto va al final.
  const bodyField = (
    <TextField
      id={ids.body}
      label={taskMode ? 'Instrucciones para los estudiantes' : 'Texto de la clase (opcional)'}
      hint={
        taskMode
          ? 'Los estudiantes las leen en la página de la tarea antes de entregar.'
          : 'Los estudiantes lo leen en la página del material. También sirve de base para los apoyos.'
      }
      multiline
      rows={8}
      value={fields.body}
      onChange={set('body')}
    />
  );

  return (
    <form className="material-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <TextField
          id={ids.title}
          label="Título"
          value={fields.title}
          onChange={set('title')}
          error={errors.title}
          autoComplete="off"
          maxLength={120}
        />
        <TextField
          id={ids.subject}
          label="Asignatura"
          value={fields.subject}
          onChange={set('subject')}
          error={errors.subject}
          list={`${id}-subjects`}
          autoComplete="off"
          maxLength={80}
        />
        <datalist id={`${id}-subjects`}>
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>

      {materias.length > 0 && (
        <div className="field narrow-field">
          <label htmlFor={ids.materiaId}>Materia</label>
          <p id={`${ids.materiaId}-hint`} className="field-hint">
            Agrupa el material y sus tareas en «Materias».
          </p>
          <select
            id={ids.materiaId}
            aria-describedby={`${ids.materiaId}-hint`}
            value={materiaId}
            onChange={(e) => {
              const value = e.target.value;
              setMateriaId(value);
              const chosen = materias.find((m) => m.id === value);
              if (chosen && !fields.subject.trim()) {
                setFields((f) => ({ ...f, subject: chosen.name }));
              }
            }}
          >
            <option value="">Según la asignatura</option>
            {materias.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {!taskMode && (
        <fieldset className="choice-group" aria-describedby={`${id}-kind-hint`}>
          <legend>Tipo de material</legend>
          <div className="segmented-choice">
            {MATERIAL_KINDS.map((kind) => (
              <label key={kind} className={fields.kind === kind ? 'selected' : ''}>
                <input
                  type="radio"
                  name={`${id}-kind`}
                  value={kind}
                  checked={fields.kind === kind}
                  onChange={() => {
                    setKindTouched(true);
                    setFields((f) => ({ ...f, kind }));
                  }}
                />
                {kind}
              </label>
            ))}
          </div>
          <p id={`${id}-kind-hint`} className="field-hint">
            {fields.kind === 'Actividad'
              ? 'Al final del formulario, en «Tarea», marca si los estudiantes la entregan y pon la fecha y la nota.'
              : '¿Quieres que los estudiantes entreguen algo con fecha y nota? Elige «Actividad».'}
          </p>
        </fieldset>
      )}

      <TextField
        label="Descripción breve (opcional)"
        hint="Una o dos frases. Aparece en la tarjeta de la biblioteca."
        multiline
        rows={2}
        maxLength={400}
        value={fields.description}
        onChange={set('description')}
      />

      <fieldset className="content-fieldset" aria-describedby={`${id}-content-hint`}>
        <legend>{taskMode ? 'Instrucciones y recursos' : 'Contenido'}</legend>
        <p id={`${id}-content-hint`} className="field-hint">
          {taskMode
            ? 'Escribe qué tienen que hacer y qué deben entregar. Si quieres, añade un archivo o un enlace de apoyo.'
            : 'Sube un archivo, pega un enlace de video o audio, o escribe el texto. Puedes combinarlos. En un audio, escribe aquí la transcripción.'}
        </p>
        {taskMode && bodyField}

        <div
          className={`drop-zone ${dragging ? 'dragging' : ''} ${contentError ? 'has-error' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!saving) chooseFile(e.dataTransfer.files[0]);
          }}
        >
          <FileUp size={24} />
          <p id={`${id}-file-hint`}>
            PDF o imagen (PNG, JPG, WEBP) de hasta 4 MB. También puedes arrastrarlo aquí.
          </p>
          <label className="button secondary file-button">
            {file || existingFile ? 'Cambiar archivo' : 'Elegir archivo'}
            <input
              ref={fileInput}
              id={ids.file}
              className="sr-only"
              type="file"
              accept={MATERIAL_FILE_TYPES.join(',')}
              disabled={saving}
              aria-describedby={[`${id}-file-hint`, contentError ? `${id}-file-error` : '']
                .filter(Boolean)
                .join(' ')}
              aria-invalid={contentError ? true : undefined}
              onChange={(e) => chooseFile(e.target.files[0])}
            />
          </label>
        </div>
        <ErrorMessage id={`${id}-file-error`}>{contentError}</ErrorMessage>

        {(file || existingFile) && (
          <div className="file-chip">
            {isImage ? <ImageIcon size={20} /> : <FileText size={20} />}
            <span>
              <strong>{file?.name ?? existingFile.name}</strong>
              {file ? ` · ${formatSize(file.size)} · se subirá al guardar` : ' · archivo actual'}
            </span>
            {file && (
              <button type="button" className="text-button" onClick={removeFile}>
                <Trash2 size={16} /> Quitar
              </button>
            )}
          </div>
        )}

        {isImage && (
          <div className="image-fields">
            {(preview || existingFile?.url) && (
              <img
                className="image-editor-preview"
                src={preview || existingFile.url}
                alt={fields.fileAlt || ''}
              />
            )}
            <div className="editor">
              {altSource && <AiDraftBadge source={altSource} />}
              <TextField
                id={ids.fileAlt}
                label="Descripción breve de la imagen"
                hint="Lo que leerá un lector de pantalla. Una frase, hasta 125 caracteres si es posible."
                value={fields.fileAlt}
                onChange={set('fileAlt')}
                error={errors.fileAlt}
                maxLength={300}
              />
              <TextField
                label="Descripción detallada (opcional)"
                hint="Datos de un gráfico, partes de un diagrama o lo que la imagen enseña."
                multiline
                rows={3}
                value={fields.fileDescription}
                onChange={set('fileDescription')}
              />
              {file && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={describing || saving}
                  onClick={suggestAlt}
                >
                  <Wand2 size={16} />{' '}
                  {describing ? 'Describiendo la imagen…' : 'Proponer descripción con IA'}
                </button>
              )}
            </div>
          </div>
        )}

        <TextField
          id={ids.videoUrl}
          label="Enlace de video o audio (opcional)"
          hint="YouTube y Vimeo se ven dentro de la página. Un enlace a un archivo MP3, OGG o M4A se escucha con un reproductor. Otros enlaces se abren en una pestaña nueva."
          type="url"
          inputMode="url"
          placeholder="https://"
          value={fields.videoUrl}
          onChange={set('videoUrl')}
          error={errors.videoUrl}
        />
        {!taskMode && bodyField}
      </fieldset>

      {fields.kind === 'Actividad' && (
        <TaskFields task={task} onChange={setTask} errors={errors} ids={ids} fixed={taskMode} />
      )}

      <ErrorMessage>{formError}</ErrorMessage>
      <div className="form-actions-row">
        <button className="button primary" type="submit" disabled={saving}>
          {saving ? (file ? 'Subiendo el archivo…' : 'Guardando…') : submitLabel}
        </button>
        {onCancel && (
          <button className="button secondary" type="button" onClick={onCancel} disabled={saving}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

function pick(material) {
  return Object.fromEntries(Object.keys(EMPTY).map((key) => [key, material[key] ?? EMPTY[key]]));
}
