import { useId } from 'react';
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Upload,
} from '../../components/icons.jsx';
import { ErrorMessage, TextField } from '../common.jsx';
import { IMAGE_TYPES, validateImage } from '../images.js';

export const SUPPORTS = [
  {
    id: 'summary',
    label: 'Resumen en lenguaje claro',
    hint: 'Ideas principales y apartados cortos, hasta 150 palabras.',
    needsText: true,
  },
  {
    id: 'glossary',
    label: 'Glosario',
    hint: 'Términos difíciles con su definición y un ejemplo cotidiano.',
    needsText: true,
  },
  {
    id: 'plain',
    label: 'Lectura fácil',
    hint: 'El mismo contenido con frases cortas. El original se conserva.',
    needsText: true,
  },
  {
    id: 'pictograms',
    label: 'Pictogramas',
    hint: 'El primer párrafo con pictogramas de ARASAAC sobre las palabras clave.',
    needsText: true,
  },
  {
    id: 'images',
    label: 'Descripción de imágenes',
    hint: 'Texto alternativo para fotos, gráficos o diagramas que uses en clase.',
    needsText: false,
  },
];

export const MIN_TEXT = 20;

const STATUS_TEXT = {
  loading: 'Generando…',
  ready: 'Listo',
  error: 'No se pudo generar',
};

/** Paso 2: el texto base, los apoyos que se quieren y el estado de cada propuesta. */
export function SupportsStep({
  material,
  baseText,
  onBaseText,
  textError,
  choices,
  onChoice,
  images,
  onImages,
  imageError,
  results,
  generating,
  onGenerate,
  onRetry,
  onReview,
  onSkip,
  announce,
}) {
  const id = useId();
  const selected = SUPPORTS.filter((s) => choices[s.id]);
  const requested = selected.filter((s) => results[s.id]);
  const readyCount = SUPPORTS.filter((s) => results[s.id]?.status === 'ready').length;
  const pdfOnly = material.file?.type === 'application/pdf' && !material.body?.trim();

  function addImages(files) {
    const accepted = [];
    for (const file of files) {
      const problem = validateImage(file);
      if (problem) {
        onImages(images, problem);
        announce(problem);
        return;
      }
      accepted.push({ file, url: URL.createObjectURL(file) });
    }
    onImages([...images, ...accepted], '');
    if (accepted.length) announce(`${accepted.length} imagen(es) añadida(s).`);
  }

  function removeImage(index) {
    URL.revokeObjectURL(images[index].url);
    onImages(
      images.filter((_, i) => i !== index),
      '',
    );
  }

  return (
    <div className="step-body">
      <TextField
        id={`${id}-text`}
        label="Texto base para los apoyos"
        hint={
          pdfOnly
            ? 'La IA no lee el PDF. Pega aquí el texto principal del documento.'
            : 'Viene del texto del material. Puedes recortarlo o pegar otro fragmento. No incluyas datos personales.'
        }
        multiline
        rows={8}
        value={baseText}
        onChange={(e) => onBaseText(e.target.value)}
        error={textError}
      />

      <fieldset className="support-options">
        <legend>Qué apoyos quieres preparar</legend>
        {SUPPORTS.map((support) => (
          <label key={support.id} className="check-row">
            <input
              type="checkbox"
              checked={Boolean(choices[support.id])}
              onChange={(e) => onChoice(support.id, e.target.checked)}
              disabled={generating}
            />
            <span>
              <strong>{support.label}</strong>
              <span className="check-hint">{support.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {choices.images && (
        <div className="image-picker">
          <label className="button secondary file-button">
            <Upload size={16} /> Añadir imágenes
            <input
              className="sr-only"
              type="file"
              multiple
              accept={IMAGE_TYPES.join(',')}
              aria-describedby={`${id}-images-hint`}
              onChange={(e) => {
                addImages([...e.target.files]);
                e.target.value = '';
              }}
            />
          </label>
          <p id={`${id}-images-hint`} className="field-hint">
            PNG, JPG, WEBP o GIF de hasta 5 MB. Se envía a la IA una copia reducida.
          </p>
          <ErrorMessage>{imageError}</ErrorMessage>
          {images.length > 0 && (
            <ul className="image-list">
              {images.map((img, i) => (
                <li key={img.url}>
                  <img src={img.url} alt="" />
                  <span>{img.file.name}</span>
                  <button type="button" className="text-button" onClick={() => removeImage(i)}>
                    <Trash2 size={16} /> Quitar <span className="sr-only">{img.file.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {requested.length > 0 && (
        <ul className="progress-list" aria-label="Estado de los apoyos" aria-live="polite">
          {requested.map((support) => {
            const result = results[support.id];
            const Icon =
              result.status === 'ready'
                ? CircleCheck
                : result.status === 'error'
                  ? CircleAlert
                  : LoaderCircle;
            return (
              <li key={support.id} className={`progress-${result.status}`}>
                <Icon size={18} />
                <span>
                  <strong>{support.label}:</strong> {STATUS_TEXT[result.status]}
                  {result.error && <span className="progress-error"> · {result.error}</span>}
                </span>
                {result.status === 'error' && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onRetry(support.id)}
                    disabled={generating}
                  >
                    <RefreshCw size={16} /> Reintentar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="step-actions">
        <button
          type="button"
          className="button primary"
          disabled={generating || !selected.length}
          onClick={onGenerate}
        >
          {generating ? 'Generando propuestas…' : 'Generar propuestas'}
        </button>
        {readyCount > 0 && !generating && (
          <button type="button" className="button secondary" onClick={onReview}>
            Revisar{' '}
            {readyCount === 1 ? 'la propuesta lista' : `las ${readyCount} propuestas listas`}
          </button>
        )}
        <button type="button" className="text-button" onClick={onSkip} disabled={generating}>
          Terminar sin apoyos
        </button>
      </div>
    </div>
  );
}
