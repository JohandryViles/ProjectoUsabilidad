import { useId, useState } from 'react';
import { Plus, Shapes, Trash2 } from '../components/icons.jsx';
import { AiDraftBadge, countWords, lines, TextField } from './common.jsx';
import { ALT_KIND, SHORT_LIMIT } from './images.js';
import { PictogramText } from './PictogramView.jsx';

export const MAX_SUMMARY_WORDS = 150;
export const MAX_PICTOGRAM_CHARS = 400;

// --- Resumen (RF-12, RF-15) ----------------------------------------------------

export function toEditableSummary(summary) {
  return {
    source: summary.source,
    sections: summary.sections.map((s) => ({ heading: s.heading, points: s.points.join('\n') })),
    keyIdeas: summary.keyIdeas.join('\n'),
  };
}

export function fromEditableSummary(edit) {
  return {
    sections: edit.sections
      .map((s) => ({ heading: s.heading.trim(), points: lines(s.points) }))
      .filter((s) => s.heading || s.points.length),
    keyIdeas: lines(edit.keyIdeas),
  };
}

export function SummaryEditor({ value, onChange }) {
  const words = countWords(
    value.sections.map((s) => `${s.heading} ${s.points}`).join(' ') + ' ' + value.keyIdeas,
  );
  const over = words > MAX_SUMMARY_WORDS;
  const updateSection = (i, key, text) =>
    onChange({
      ...value,
      sections: value.sections.map((sec, j) => (j === i ? { ...sec, [key]: text } : sec)),
    });

  return (
    <div className="editor">
      <AiDraftBadge source={value.source} />
      <p className={`word-count ${over ? 'over' : ''}`}>
        {words} de {MAX_SUMMARY_WORDS} palabras
        {over ? '. Acórtalo para que se lea en menos de un minuto.' : ''}
      </p>
      <TextField
        label="Ideas principales"
        hint="Una idea por línea."
        multiline
        rows={3}
        value={value.keyIdeas}
        onChange={(e) => onChange({ ...value, keyIdeas: e.target.value })}
      />
      {value.sections.map((section, i) => (
        <div className="section-editor" key={i}>
          <TextField
            label={`Encabezado del apartado ${i + 1}`}
            value={section.heading}
            onChange={(e) => updateSection(i, 'heading', e.target.value)}
          />
          <TextField
            label={`Puntos del apartado ${i + 1}`}
            hint="Un punto por línea."
            multiline
            rows={3}
            value={section.points}
            onChange={(e) => updateSection(i, 'points', e.target.value)}
          />
        </div>
      ))}
    </div>
  );
}

// --- Glosario (RF-12, RF-16) ---------------------------------------------------

export const usableTerms = (terms) => terms.filter((t) => t.term.trim() && t.definition.trim());

export function GlossaryEditor({ value, onChange, announce }) {
  const updateTerm = (i, key, text) =>
    onChange({ ...value, terms: value.terms.map((t, j) => (j === i ? { ...t, [key]: text } : t)) });

  return (
    <div className="editor">
      <AiDraftBadge source={value.source} />
      {value.terms.length === 0 && (
        <p className="field-hint">La IA no encontró términos difíciles. Puedes añadirlos tú.</p>
      )}
      {value.terms.map((term, i) => (
        <div className="term-editor" key={i}>
          <TextField
            label={`Término ${i + 1}`}
            value={term.term}
            onChange={(e) => updateTerm(i, 'term', e.target.value)}
          />
          <TextField
            label={`Definición de «${term.term || `término ${i + 1}`}»`}
            multiline
            rows={2}
            value={term.definition}
            onChange={(e) => updateTerm(i, 'definition', e.target.value)}
          />
          <TextField
            label="Ejemplo cotidiano"
            value={term.example}
            onChange={(e) => updateTerm(i, 'example', e.target.value)}
          />
          <button
            type="button"
            className="text-button"
            onClick={() => {
              onChange({ ...value, terms: value.terms.filter((_, j) => j !== i) });
              announce(`Término ${i + 1} quitado.`);
            }}
          >
            <Trash2 size={16} /> Quitar término {i + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="button secondary"
        onClick={() =>
          onChange({ ...value, terms: [...value.terms, { term: '', definition: '', example: '' }] })
        }
      >
        <Plus size={16} /> Añadir término
      </button>
    </div>
  );
}

// --- Lectura fácil (RF-13, RF-21) ----------------------------------------------

export function PlainEditor({ value, onChange }) {
  const id = useId();
  return (
    <div className="editor">
      <AiDraftBadge source={value.source} />
      <div className="compare">
        <section aria-labelledby={`${id}-original`}>
          <h4 id={`${id}-original`}>Texto original</h4>
          <p className="original-text">{value.original}</p>
        </section>
        <section aria-labelledby={`${id}-simple`}>
          <h4 id={`${id}-simple`}>Versión más fácil</h4>
          <TextField
            label="Edita la versión más fácil"
            multiline
            rows={8}
            value={value.simplified}
            onChange={(e) => onChange({ ...value, simplified: e.target.value })}
          />
        </section>
      </div>
      {value.changes?.length > 0 && (
        <div>
          <h4>Qué cambió la IA</h4>
          <ul className="change-list">
            {value.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// --- Pictogramas (RF-17) -------------------------------------------------------

export function firstParagraph(text) {
  return (text.split(/\n\s*\n/)[0] ?? '').trim().slice(0, MAX_PICTOGRAM_CHARS);
}

export function PictogramEditor({ value, onChange }) {
  const [preview, setPreview] = useState(value.text);
  const tooShort = value.text.trim().length < 20;
  return (
    <div className="editor">
      <TextField
        label="Texto que se muestra con pictogramas"
        hint={`Frases cortas funcionan mejor. Hasta ${MAX_PICTOGRAM_CHARS} caracteres.`}
        multiline
        rows={3}
        maxLength={MAX_PICTOGRAM_CHARS}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
      />
      <div className="tool-actions">
        <button
          type="button"
          className="button secondary"
          disabled={tooShort || preview === value.text}
          onClick={() => setPreview(value.text)}
        >
          <Shapes size={16} /> Actualizar la vista previa
        </button>
      </div>
      {preview.trim().length >= 20 && <PictogramText text={preview} />}
      <p className="field-hint">
        Comprueba que cada pictograma corresponda al sentido de la palabra antes de publicar.
      </p>
    </div>
  );
}

// --- Descripción de imágenes (RF-03, RF-11) -------------------------------------

export function altTextProblem(item) {
  if (!item.short.trim()) return `Escribe el texto alternativo de «${item.name}».`;
  if (item.short.length > SHORT_LIMIT) {
    return `El texto alternativo de «${item.name}» supera ${SHORT_LIMIT} caracteres.`;
  }
  return '';
}

export function AltTextEditor({ value, onChange }) {
  const id = useId();
  const tooLong = value.short.length > SHORT_LIMIT;
  const update = (key, text) => onChange({ ...value, [key]: text });
  return (
    <div className="editor image-editor">
      {value.preview && (
        <img className="image-editor-preview" src={value.preview} alt={value.short || ''} />
      )}
      <div className="editor">
        <p className="field-hint">{value.name}</p>
        <AiDraftBadge source={value.source} />
        <div className="field">
          <label htmlFor={`${id}-kind`}>Tipo de imagen</label>
          <select
            id={`${id}-kind`}
            value={value.kind}
            onChange={(e) => update('kind', e.target.value)}
          >
            {Object.entries(ALT_KIND).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="Texto alternativo breve"
          hint={`${value.short.length} de ${SHORT_LIMIT} caracteres.`}
          error={tooLong ? `Acórtalo a ${SHORT_LIMIT} caracteres o menos.` : ''}
          value={value.short}
          onChange={(e) => update('short', e.target.value)}
        />
        <TextField
          label="Descripción ampliada"
          multiline
          rows={4}
          value={value.long}
          onChange={(e) => update('long', e.target.value)}
        />
        <TextField
          label="Datos importantes"
          hint="Uno por línea. En gráficos, incluye los valores principales."
          multiline
          rows={3}
          value={value.dataPoints}
          onChange={(e) => update('dataPoints', e.target.value)}
        />
      </div>
    </div>
  );
}
