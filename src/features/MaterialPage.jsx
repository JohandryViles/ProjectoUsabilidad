import { useEffect, useId, useState } from 'react';
import { api } from '../api/client.js';
import {
  ArrowLeft,
  ClipboardCheck,
  Eye,
  FilePlus2,
  Pencil,
  Send,
  Trash2,
} from '../components/icons.jsx';
import { exampleMaterials, formatDate, materialFormat } from '../data/materials.js';
import { PAGE_HASH, prepareHash, submissionsHash, taskHash } from '../hooks/useNavigation.js';
import { DueDate } from './course/shared.jsx';
import { ApprovedTranscript } from './ApprovedTranscript.jsx';
import { ErrorMessage } from './common.jsx';
import { AdaptationsView, useAdaptations, useGlossaryTerms } from './MaterialAdaptations.jsx';
import { MaterialViewer } from './MaterialViewer.jsx';
import { MaterialForm } from './prepare/MaterialForm.jsx';

const SUPPORT_LABELS = [
  ['summary', 'Resumen'],
  ['glossary', 'Glosario'],
  ['plain', 'Lectura fácil'],
  ['pictogramText', 'Pictogramas'],
  ['altTexts', 'Descripción de imágenes'],
];

const hasContent = (value) =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === 'string'
      ? Boolean(value.trim())
      : Boolean(value && (value.sections?.length || value.keyIdeas?.length || value.simplified));

/**
 * Carga un material. Si el servidor no responde y es uno de los ejemplos, usa la
 * copia local para que la página siga siendo legible sin conexión.
 */
function useMaterial(materialId, version) {
  const [result, setResult] = useState({ id: null, state: 'loading' });
  useEffect(() => {
    let active = true;
    api(`/materials/${encodeURIComponent(materialId)}`, { timeoutMs: 8000 })
      .then((material) => active && setResult({ id: materialId, state: 'ready', material }))
      .catch((error) => {
        if (!active) return;
        const example = exampleMaterials.find((m) => m.id === materialId);
        if (example && error.code !== 'not_found') {
          setResult({ id: materialId, state: 'ready', material: example, offline: true });
        } else {
          setResult({
            id: materialId,
            state: error.code === 'not_found' ? 'missing' : 'error',
            error: error.message,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [materialId, version]);
  return result.id === materialId ? result : { state: 'loading' };
}

/**
 * Página de un material. El estudiante ve el contenido, la transcripción aprobada y
 * los apoyos publicados. El docente puede cambiar a «Vista estudiante» para ver
 * exactamente eso, y en «Vista docente» ve el estado de los apoyos y sus acciones.
 * `embedded`: dentro de la vista de clase (sin enlace de vuelta y con h2).
 */
export function MaterialPage({
  materialId,
  initialView,
  isTeacher = false,
  defaultPictograms = false,
  embedded = false,
  announce = () => {},
  onSaved = () => {},
  onDeleted = () => {},
}) {
  const id = useId();
  const [version, setVersion] = useState(0);
  const loaded = useMaterial(materialId, version);
  const adaptations = useAdaptations(materialId);
  const published = adaptations.data?.published ?? null;
  const terms = useGlossaryTerms(published?.glossary);
  const [view, setView] = useState(initialView === 'student' || !isTeacher ? 'student' : 'teacher');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const teacherView = isTeacher && view === 'teacher';
  const Title = embedded ? 'h2' : 'h1';
  const Section = embedded ? 'h3' : 'h2';

  if (loaded.state === 'loading') return <p role="status">Cargando el material…</p>;
  if (loaded.state !== 'ready') {
    return (
      <div className="empty-state">
        <h2>{loaded.state === 'missing' ? 'Este material ya no existe' : 'No se pudo abrir'}</h2>
        <p>{loaded.error}</p>
        {!embedded && (
          <a className="button primary" href={PAGE_HASH.library}>
            Volver a la biblioteca
          </a>
        )}
      </div>
    );
  }

  const { material } = loaded;
  const format = materialFormat(material);

  async function remove() {
    setDeleting(true);
    setDeleteError('');
    try {
      await api(`/materials/${encodeURIComponent(material.id)}`, { method: 'DELETE' });
      onDeleted(material);
    } catch (error) {
      setDeleteError(error.message);
      setDeleting(false);
    }
  }

  return (
    <article className="material-page" aria-labelledby={`${id}-title`}>
      {terms.popover}
      {!embedded && (
        <a className="back-link" href={PAGE_HASH.library}>
          <ArrowLeft size={16} /> Biblioteca
        </a>
      )}

      <header className="material-header">
        <p className="material-meta">
          <span>{material.subject}</span>
          <span>{format.label}</span>
          {material.kind !== format.label && <span>{material.kind}</span>}
          <span>
            {material.isExample
              ? 'Material de ejemplo'
              : `Publicado el ${formatDate(material.createdAt)}`}
          </span>
        </p>
        <Title id={`${id}-title`} className="material-title">
          {material.title}
        </Title>
        {material.description && <p className="material-lead">{material.description}</p>}
      </header>

      {isTeacher && (
        <div className="view-switch" role="group" aria-label="Cómo ver este material">
          <button
            type="button"
            aria-pressed={view === 'teacher'}
            onClick={() => setView('teacher')}
          >
            <Pencil size={16} /> Vista docente
          </button>
          <button
            type="button"
            aria-pressed={view === 'student'}
            onClick={() => setView('student')}
          >
            <Eye size={16} /> Vista estudiante
          </button>
        </div>
      )}
      {isTeacher && view === 'student' && (
        <p className="preview-note">Así lo ven tus estudiantes: solo lo publicado.</p>
      )}
      {loaded.offline && (
        <p className="preview-note">Sin conexión con el servidor: se muestra la copia local.</p>
      )}

      {material.acceptsSubmissions && !teacherView && (
        <div className="task-callout">
          <p>
            <strong>Esta actividad es una tarea.</strong> <DueDate dueAt={material.dueAt} />
          </p>
          <a className="button primary" href={taskHash(material.id)}>
            <Send size={16} /> Ir a la tarea para entregarla
          </a>
        </div>
      )}

      {teacherView && material.acceptsSubmissions && (
        <div className="task-callout">
          <p>
            <strong>Tarea con entregas.</strong> <DueDate dueAt={material.dueAt} done />
          </p>
          <a className="button primary" href={submissionsHash(material.id)}>
            <ClipboardCheck size={16} /> Ver y calificar las entregas
          </a>
        </div>
      )}

      {teacherView && (
        <section className="teacher-panel" aria-labelledby={`${id}-manage`}>
          <Section id={`${id}-manage`}>Apoyos de este material</Section>
          {adaptations.state === 'loading' && (
            <p role="status">Cargando el estado de los apoyos…</p>
          )}
          {adaptations.state === 'error' && <p role="alert">{adaptations.error}</p>}
          {adaptations.state === 'ready' && (
            <ul className="support-status">
              {SUPPORT_LABELS.map(([key, label]) => {
                const live = hasContent(published?.[key]);
                const draft = !live && hasContent(adaptations.data?.draft?.[key]);
                return (
                  <li key={key} className={live ? 'is-live' : draft ? 'is-draft' : 'is-none'}>
                    <span>{label}</span>
                    <span className="status-text">
                      {live ? 'Publicado' : draft ? 'Borrador sin publicar' : 'Sin preparar'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="step-actions">
            <a className="button primary" href={prepareHash(material.id)}>
              <FilePlus2 size={16} /> Preparar apoyos
            </a>
            <button
              type="button"
              className="button secondary"
              aria-expanded={editing}
              onClick={() => setEditing((v) => !v)}
            >
              <Pencil size={16} /> {editing ? 'Cerrar edición' : 'Editar datos y contenido'}
            </button>
            {!confirmDelete && (
              <button
                type="button"
                className="text-button danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={16} /> Eliminar material
              </button>
            )}
          </div>
          {confirmDelete && (
            <div className="confirm-row" role="group" aria-label="Confirmar eliminación">
              <p>
                ¿Eliminar «{material.title}»? Se borran también su archivo y sus apoyos. No se puede
                deshacer.
              </p>
              <button
                type="button"
                className="button primary"
                autoFocus
                disabled={deleting}
                onClick={remove}
              >
                {deleting ? 'Eliminando…' : 'Sí, eliminar'}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => setConfirmDelete(false)}
              >
                Cancelar
              </button>
            </div>
          )}
          <ErrorMessage>{deleteError}</ErrorMessage>
          {editing && (
            <MaterialForm
              material={material}
              announce={announce}
              submitLabel="Guardar cambios"
              onCancel={() => setEditing(false)}
              onSaved={(saved, { partial } = {}) => {
                onSaved(saved);
                if (partial) return;
                setEditing(false);
                setVersion((v) => v + 1);
                announce('Cambios guardados. Los estudiantes ya ven la versión nueva.');
              }}
            />
          )}
        </section>
      )}

      <MaterialViewer
        material={material}
        renderText={terms.render}
        headingLevel={embedded ? 3 : 2}
      />

      <section className="material-section" aria-labelledby={`${id}-transcript`}>
        <Section id={`${id}-transcript`}>Transcripción de la clase</Section>
        <ApprovedTranscript materialId={material.id} />
      </section>

      <section className="material-section" aria-labelledby={`${id}-supports`}>
        <Section id={`${id}-supports`}>Apoyos para estudiar</Section>
        {adaptations.state === 'loading' && <p role="status">Cargando los apoyos…</p>}
        {adaptations.state === 'error' && <p role="alert">{adaptations.error}</p>}
        {adaptations.state === 'ready' && (
          <AdaptationsView
            key={material.id}
            published={published}
            defaultPictograms={defaultPictograms}
            terms={terms}
            headingLevel={embedded ? 4 : 3}
          />
        )}
      </section>
    </article>
  );
}
