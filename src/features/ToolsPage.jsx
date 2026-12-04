import { useEffect, useId, useRef, useState } from 'react';
import { api, saveAdaptations, useApiMode } from '../api/client.js';
import { ArrowLeft, Captions, Check, FilePlus2 } from '../components/icons.jsx';
import { materialHash, submissionsHash } from '../hooks/useNavigation.js';
import { DueDate } from './course/shared.jsx';
import { ErrorMessage } from './common.jsx';
import { firstParagraph, fromEditableSummary, toEditableSummary, usableTerms } from './editors.jsx';
import { describeImage } from './images.js';
import { LiveCaptions } from './LiveCaptions.jsx';
import { MaterialForm } from './prepare/MaterialForm.jsx';
import { ReviewStep } from './prepare/ReviewStep.jsx';
import { MIN_TEXT, SUPPORTS, SupportsStep } from './prepare/SupportsStep.jsx';

const MODE_TEXT = {
  checking: 'Comprobando la conexión con el servidor…',
  gemini: 'IA conectada (Gemini). Revisa cada propuesta antes de publicarla.',
  claude: 'IA conectada (Claude). Revisa cada propuesta antes de publicarla.',
  demo: 'Modo demo: la IA responde con ejemplos fijos para probar el recorrido.',
  offline: 'El servidor no está disponible. Recarga la página para volver a intentarlo.',
};

const STEPS = ['Material', 'Apoyos', 'Revisar y publicar'];

const DEFAULT_CHOICES = {
  summary: true,
  glossary: true,
  plain: false,
  pictograms: false,
  images: false,
};

/**
 * Vista del docente: sube un material y prepara sus apoyos en tres pasos.
 * 1. Material: uno nuevo (queda publicado en la biblioteca al guardarlo) o uno existente.
 * 2. Apoyos: el texto base y los apoyos que la IA debe proponer.
 * 3. Revisar y publicar: todo se edita en una página y se publica con una sola confirmación.
 */
export function ToolsPage({ announce, materials, initialMaterialId, onMaterialSaved }) {
  const mode = useApiMode();
  const id = useId();
  const [tab, setTab] = useState('prepare');
  const [step, setStep] = useState(1);
  const [source, setSource] = useState(initialMaterialId ? 'existing' : 'new');
  const [existingId, setExistingId] = useState(initialMaterialId ?? materials[0]?.id ?? '');
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [material, setMaterial] = useState(null);
  const [baseText, setBaseText] = useState('');
  const [textError, setTextError] = useState('');
  const [choices, setChoices] = useState(DEFAULT_CHOICES);
  const [images, setImages] = useState([]);
  const [imageError, setImageError] = useState('');
  const [results, setResults] = useState({});
  const [generating, setGenerating] = useState(false);
  const [published, setPublished] = useState(null);
  const headingRef = useRef(null);
  const moved = useRef(false);

  const subjects = [...new Set(materials.map((m) => m.subject))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );

  // Al cambiar de paso, el foco va al título del paso y se anuncia dónde estamos.
  useEffect(() => {
    if (!moved.current) return;
    headingRef.current?.focus();
  }, [step]);

  function goTo(next, message) {
    moved.current = true;
    setStep(next);
    const label = next === 'done' ? 'Material listo' : `Paso ${next} de 3: ${STEPS[next - 1]}`;
    announce(message ? `${label}. ${message}` : label);
  }

  function selectMaterial(full) {
    setMaterial(full);
    setBaseText(full.body ?? '');
    setResults({});
    setPublished(null);
    goTo(2);
  }

  async function loadExisting(materialId) {
    setLoadingExisting(true);
    setLoadError('');
    try {
      selectMaterial(await api(`/materials/${encodeURIComponent(materialId)}`));
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoadingExisting(false);
    }
  }

  // Desde «Añadir apoyos» de la página del material se llega con el material elegido.
  useEffect(() => {
    if (initialMaterialId) loadExisting(initialMaterialId);
    // Solo al entrar: la ruta con otro material vuelve a montar la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setResult = (key, value) => setResults((r) => ({ ...r, [key]: { ...r[key], ...value } }));

  async function generateOne(key) {
    setResult(key, { status: 'loading', error: '' });
    try {
      let value;
      const text = baseText.trim();
      if (key === 'summary') {
        value = toEditableSummary(
          await api('/ai/summary', { method: 'POST', body: { text, title: material.title } }),
        );
      } else if (key === 'glossary') {
        const result = await api('/ai/glossary', { method: 'POST', body: { text } });
        value = { source: result.source, terms: result.terms };
      } else if (key === 'plain') {
        const result = await api('/ai/plain-language', { method: 'POST', body: { text } });
        value = {
          source: result.source,
          original: result.original,
          simplified: result.simplified,
          changes: result.changes,
        };
      } else if (key === 'pictograms') {
        value = { text: firstParagraph(text) };
      } else {
        value = await Promise.all(
          images.map(async ({ file, url }) => {
            const result = await describeImage(file, `${material.title} · ${material.subject}`);
            return {
              name: file.name,
              preview: url,
              source: result.source,
              kind: result.kind,
              short: result.short,
              long: result.long,
              dataPoints: result.dataPoints.join('\n'),
            };
          }),
        );
      }
      setResult(key, { status: 'ready', value, include: true });
      return true;
    } catch (error) {
      setResult(key, { status: 'error', error: error.message || 'Ocurrió un error inesperado.' });
      return false;
    }
  }

  async function generate(keys) {
    const needsText = keys.some((k) => SUPPORTS.find((s) => s.id === k).needsText);
    if (needsText && baseText.trim().length < MIN_TEXT) {
      setTextError(
        `Escribe o pega al menos ${MIN_TEXT} caracteres para que la IA tenga de dónde partir.`,
      );
      document.getElementById(`${id}-supports`)?.querySelector('textarea')?.focus();
      return;
    }
    if (keys.includes('images') && !images.length) {
      setImageError('Añade al menos una imagen o desmarca «Descripción de imágenes».');
      return;
    }
    setTextError('');
    setImageError('');
    setGenerating(true);
    const outcomes = await Promise.all(keys.map(generateOne));
    setGenerating(false);
    const failed = outcomes.filter((ok) => !ok).length;
    if (!failed) goTo(3, 'Las propuestas están listas para revisar.');
    else
      announce(
        `${failed} de ${keys.length} propuestas no se pudieron generar. Puedes reintentarlas.`,
      );
  }

  async function publish(status, included) {
    const fields = {};
    for (const { id: key } of included) {
      const { value } = results[key];
      if (key === 'summary') fields.summary = fromEditableSummary(value);
      if (key === 'glossary') fields.glossary = usableTerms(value.terms);
      if (key === 'plain')
        fields.plain = { original: value.original, simplified: value.simplified.trim() };
      if (key === 'pictograms') fields.pictogramText = value.text.trim();
      if (key === 'images') {
        fields.altTexts = value.map((item) => ({
          name: item.name,
          kind: item.kind,
          short: item.short.trim(),
          long: item.long.trim(),
          dataPoints: item.dataPoints
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean),
        }));
      }
    }
    if (fields.altTexts) {
      // Conserva las descripciones de otras imágenes ya guardadas para este material.
      const current = await api(`/materials/${encodeURIComponent(material.id)}/adaptations`);
      const previous = current.draft?.altTexts ?? current.published?.altTexts ?? [];
      fields.altTexts = [
        ...previous.filter((a) => !fields.altTexts.some((n) => n.name === a.name)),
        ...fields.altTexts,
      ];
    }
    await saveAdaptations(material.id, fields, status);
    if (status === 'approved') {
      setPublished(included.map((s) => s.label));
      goTo('done', `${included.length} apoyos publicados.`);
    }
  }

  function restart() {
    setMaterial(null);
    setResults({});
    setPublished(null);
    setBaseText('');
    setImages([]);
    setChoices(DEFAULT_CHOICES);
    setSource('new');
    goTo(1);
  }

  const reached = material ? (Object.values(results).some((r) => r.status === 'ready') ? 3 : 2) : 1;

  return (
    <div className="prepare-page">
      <p className={`mode-banner mode-${mode}`} role="status">
        {MODE_TEXT[mode]}
      </p>

      <div className="tabs" role="tablist" aria-label="Herramientas del docente">
        {[
          ['prepare', 'Preparar material', FilePlus2],
          ['captions', 'Subtítulos en directo', Captions],
        ].map(([key, label, Icon]) => (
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
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                const next = key === 'prepare' ? 'captions' : 'prepare';
                setTab(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }
            }}
          >
            <Icon size={18} /> {label}
          </button>
        ))}
      </div>

      <section
        id={`${id}-panel-captions`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-captions`}
        hidden={tab !== 'captions'}
        className="panel"
      >
        <CaptionsPanel
          materials={materials}
          materialId={material?.id}
          announce={announce}
          onUseAsText={(text) => {
            setBaseText(text);
            setTab('prepare');
            announce(
              material
                ? 'Transcripción copiada al texto base de los apoyos.'
                : 'Transcripción copiada. Elige o sube el material para usarla en los apoyos.',
            );
          }}
        />
      </section>

      <section
        id={`${id}-panel-prepare`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-prepare`}
        hidden={tab !== 'prepare'}
        className="panel"
      >
        {step !== 'done' && (
          <ol className="stepper" aria-label="Pasos">
            {STEPS.map((label, i) => {
              const n = i + 1;
              const state = step === n ? 'current' : n < step || n <= reached ? 'done' : 'todo';
              const canGo = step !== n && n <= reached && !generating;
              return (
                <li
                  key={label}
                  className={`step-${state}`}
                  aria-current={step === n ? 'step' : undefined}
                >
                  {canGo ? (
                    <button type="button" onClick={() => goTo(n)}>
                      <span className="step-number">{n < step ? <Check size={14} /> : n}</span>
                      {label}
                    </button>
                  ) : (
                    <span className="step-label">
                      <span className="step-number">{n}</span>
                      {label}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {step === 1 && (
          <div className="step">
            <h2 ref={headingRef} tabIndex={-1}>
              {material ? 'Datos del material' : 'Elige o sube el material'}
            </h2>
            {!material && (
              <fieldset className="choice-group">
                <legend className="sr-only">Origen del material</legend>
                <div className="segmented-choice">
                  {[
                    ['new', 'Subir un material nuevo'],
                    ['existing', 'Usar uno de la biblioteca'],
                  ].map(([value, label]) => (
                    <label key={value} className={source === value ? 'selected' : ''}>
                      <input
                        type="radio"
                        name={`${id}-source`}
                        value={value}
                        checked={source === value}
                        onChange={() => setSource(value)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {source === 'existing' && !material ? (
              <div className="step-body">
                <div className="field">
                  <label htmlFor={`${id}-existing`}>Material de la biblioteca</label>
                  <select
                    id={`${id}-existing`}
                    value={existingId}
                    onChange={(e) => setExistingId(e.target.value)}
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} · {m.subject}
                      </option>
                    ))}
                  </select>
                </div>
                <ErrorMessage>{loadError}</ErrorMessage>
                <div className="step-actions">
                  <button
                    type="button"
                    className="button primary"
                    disabled={!existingId || loadingExisting}
                    onClick={() => loadExisting(existingId)}
                  >
                    {loadingExisting ? 'Cargando…' : 'Continuar con este material'}
                  </button>
                </div>
              </div>
            ) : (
              <MaterialForm
                key={material?.id ?? 'new'}
                material={material}
                subjects={subjects}
                announce={announce}
                submitLabel={material ? 'Guardar y continuar' : 'Publicar material'}
                onSaved={(saved, { partial } = {}) => {
                  onMaterialSaved(saved);
                  if (partial) return;
                  const isNew = !material;
                  setMaterial(saved);
                  setBaseText((text) => text || saved.body || '');
                  goTo(
                    2,
                    isNew
                      ? `«${saved.title}» ya está en la biblioteca. Ahora puedes preparar sus apoyos.`
                      : 'Cambios guardados.',
                  );
                }}
              />
            )}
            {!material && source === 'new' && (
              <p className="field-hint">
                Al publicarlo, el material aparece en la biblioteca para estudiantes y docentes. Los
                apoyos se añaden en el paso siguiente.
              </p>
            )}
          </div>
        )}

        {step === 2 && material && (
          <div className="step" id={`${id}-supports`}>
            <h2 ref={headingRef} tabIndex={-1}>
              Apoyos para «{material.title}»
            </h2>
            <p className="step-intro">
              La IA propone cada apoyo a partir del texto base. Nada se publica hasta que lo revises
              en el paso siguiente.
            </p>
            <SupportsStep
              material={material}
              baseText={baseText}
              onBaseText={setBaseText}
              textError={textError}
              choices={choices}
              onChoice={(key, value) => setChoices((c) => ({ ...c, [key]: value }))}
              images={images}
              onImages={(list, error) => {
                setImages(list);
                setImageError(error);
              }}
              imageError={imageError}
              results={results}
              generating={generating}
              onGenerate={() => generate(SUPPORTS.filter((s) => choices[s.id]).map((s) => s.id))}
              onRetry={(key) => generate([key])}
              onReview={() => goTo(3)}
              onSkip={() => {
                setPublished([]);
                goTo('done');
              }}
              announce={announce}
            />
          </div>
        )}

        {step === 3 && material && (
          <div className="step">
            <h2 ref={headingRef} tabIndex={-1}>
              Revisa antes de publicar
            </h2>
            <p className="step-intro">
              Edita lo que haga falta y quita la marca de lo que no quieras publicar.
            </p>
            <ReviewStep
              material={material}
              results={results}
              onChange={(key, value) => setResult(key, { value })}
              onInclude={(key, include) => setResult(key, { include })}
              onPublish={publish}
              announce={announce}
            />
            <button type="button" className="text-button back-button" onClick={() => goTo(2)}>
              <ArrowLeft size={16} /> Volver a los apoyos
            </button>
          </div>
        )}

        {step === 'done' && material && (
          <div className="step done-step">
            <h2 ref={headingRef} tabIndex={-1}>
              «{material.title}» está en la biblioteca
            </h2>
            {published?.length ? (
              <>
                <p>Los estudiantes ya ven estos apoyos:</p>
                <ul className="done-list">
                  {published.map((label) => (
                    <li key={label}>
                      <Check size={16} /> {label}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                Los estudiantes ven el material sin apoyos. Puedes añadirlos cuando quieras desde su
                página.
              </p>
            )}
            {material.acceptsSubmissions && (
              <div className="task-callout">
                <p>
                  <strong>Es una tarea:</strong> los estudiantes ya pueden entregarla.{' '}
                  <DueDate dueAt={material.dueAt} />{' '}
                  {material.gradingMode === 'ia'
                    ? 'La IA propondrá la nota de cada entrega y tú la revisarás.'
                    : 'La calificarás tú; puedes pedir sugerencias a la IA.'}
                </p>
                <a className="button secondary" href={submissionsHash(material.id)}>
                  Ver las entregas
                </a>
              </div>
            )}
            <div className="step-actions">
              <a className="button primary" href={materialHash(material.id, 'student')}>
                Ver como estudiante
              </a>
              <a className="button secondary" href={materialHash(material.id)}>
                Abrir la página del material
              </a>
              <button type="button" className="text-button" onClick={restart}>
                Preparar otro material
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function CaptionsPanel({ materials, materialId, announce, onUseAsText }) {
  const id = useId();
  const [selected, setSelected] = useState(materialId ?? materials[0]?.id ?? '');
  return (
    <div className="step">
      <h2>Subtítulos y transcripción de la clase</h2>
      <p className="step-intro">
        Captura la voz de la clase, corrige la transcripción y apruébala para que los estudiantes la
        lean en la página del material.
      </p>
      <div className="field narrow-field">
        <label htmlFor={`${id}-material`}>Material de la clase</label>
        <select
          id={`${id}-material`}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title} · {m.subject}
            </option>
          ))}
        </select>
      </div>
      <LiveCaptions announce={announce} materialId={selected} onUseAsText={onUseAsText} />
    </div>
  );
}
