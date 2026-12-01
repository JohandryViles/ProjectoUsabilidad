import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { IconButton } from '../components/IconButton.jsx';
import { Switch } from '../components/Switch.jsx';
import { BookOpen, Shapes, X } from '../components/icons.jsx';
import { PictogramText } from './PictogramView.jsx';

/**
 * Reemplaza menciones exactas de términos del glosario en un texto por botones
 * interactivos que abren el popover emergente accesible (RF-16, WCAG 1.4.13).
 */
export function renderWithGlossaryButtons(text, glossary, onSelectTerm, activeTerm) {
  if (!text || !glossary || !glossary.length) return text;

  // Ordenar términos por longitud descendente para evitar solapamientos
  const sortedTerms = [...glossary]
    .filter((g) => g.term?.trim())
    .sort((a, b) => b.term.length - a.term.length);
  if (!sortedTerms.length) return text;

  const escapedTerms = sortedTerms.map((t) => t.term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`\\b(${escapedTerms.join('|')})\\b`, 'gi');

  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const matchedWord = match[0];
    const item = sortedTerms.find((t) => t.term.toLowerCase() === matchedWord.toLowerCase());
    const isCurrent = activeTerm?.term?.toLowerCase() === item?.term?.toLowerCase();

    parts.push(
      <button
        key={`glossary-btn-${match.index}`}
        type="button"
        className={`inline-glossary-term-button ${isCurrent ? 'active' : ''}`}
        onClick={(e) => onSelectTerm(item, e.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={isCurrent}
        aria-label={`Ver definición de ${item.term}`}
      >
        {matchedWord}
      </button>,
    );
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

/**
 * Estado del popover del glosario (RF-16). Devuelve `render(text)`, que marca los
 * términos de un texto, y `popover`, el elemento que hay que pintar una sola vez.
 * Escape lo cierra y el foco vuelve al término que lo abrió.
 */
export function useGlossaryTerms(glossary) {
  const [activeTerm, setActiveTerm] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  const close = useCallback(() => {
    setActiveTerm(null);
    triggerRef.current?.focus();
    triggerRef.current = null;
  }, []);

  function select(termObj, buttonElement) {
    if (activeTerm?.term === termObj.term) {
      setActiveTerm(null);
      triggerRef.current = null;
    } else {
      triggerRef.current = buttonElement;
      setActiveTerm(termObj);
    }
  }

  useEffect(() => {
    if (!activeTerm) return undefined;
    popoverRef.current?.focus();
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeTerm, close]);

  const popover = activeTerm && (
    <div
      role="dialog"
      aria-label={`Definición de ${activeTerm.term}`}
      className="glossary-floating-popover"
      ref={popoverRef}
      tabIndex={-1}
    >
      <div className="glossary-popover-header">
        <div>
          <span className="popover-label">
            <BookOpen size={16} /> Término del glosario
          </span>
          <h4>{activeTerm.term}</h4>
        </div>
        <IconButton label="Cerrar definición (Escape)" onClick={close}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="glossary-popover-body">
        <p>{activeTerm.definition}</p>
        {activeTerm.example && (
          <p className="glossary-example">
            <strong>Ejemplo:</strong> {activeTerm.example}
          </p>
        )}
      </div>
    </div>
  );

  return {
    render: (text) => renderWithGlossaryButtons(text, glossary, select, activeTerm),
    popover,
  };
}

/**
 * Carga las adaptaciones de un material. Con sesión de docente la respuesta trae
 * también el borrador (`data.draft`); al resto solo le llega `data.published`.
 */
export function useAdaptations(materialId) {
  const [result, setResult] = useState({ id: null, state: 'loading', data: null, error: '' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    api(`/materials/${encodeURIComponent(materialId)}/adaptations`, { timeoutMs: 8000 })
      .then((data) => active && setResult({ id: materialId, state: 'ready', data, error: '' }))
      .catch(
        (error) =>
          active && setResult({ id: materialId, state: 'error', data: null, error: error.message }),
      );
    return () => {
      active = false;
    };
  }, [materialId, version]);

  const current = result.id === materialId ? result : { state: 'loading', data: null, error: '' };
  return { ...current, reload: () => setVersion((v) => v + 1) };
}

/**
 * Vista de estudiante: muestra solo las adaptaciones aprobadas por el docente
 * (RF-03, RF-15, RF-16, RF-17). `terms` permite compartir el popover del glosario
 * con el resto de la página.
 */
export function AdaptationsView({ published, defaultPictograms = false, terms, headingLevel = 3 }) {
  const [showPictograms, setShowPictograms] = useState(defaultPictograms);
  const own = useGlossaryTerms(published?.glossary);
  const glossaryTerms = terms ?? own;
  const H = `h${headingLevel}`;
  const Sub = `h${headingLevel + 1}`;

  if (!published) {
    return <p role="status">Todavía no hay apoyos aprobados para esta clase.</p>;
  }
  const { summary, glossary, plain, altTexts, pictogramText } = published;
  const hasSummary = summary?.sections?.length > 0 || summary?.keyIdeas?.length > 0;
  const hasAny =
    hasSummary ||
    glossary?.length > 0 ||
    plain?.simplified ||
    pictogramText ||
    altTexts?.length > 0;
  if (!hasAny) return <p role="status">Todavía no hay apoyos aprobados para esta clase.</p>;

  return (
    <div className="adaptations">
      {!terms && glossaryTerms.popover}

      {hasSummary && (
        <section aria-labelledby="adapt-summary">
          <H id="adapt-summary">Resumen en lenguaje claro</H>
          {summary.keyIdeas?.length > 0 && (
            <div className="key-ideas">
              <Sub>Ideas principales</Sub>
              <ul>
                {summary.keyIdeas.map((idea) => (
                  <li key={idea}>{glossaryTerms.render(idea)}</li>
                ))}
              </ul>
            </div>
          )}
          {(summary.sections ?? []).map((s) => (
            <div key={s.heading}>
              <Sub>{s.heading}</Sub>
              <ul>
                {s.points.map((p) => (
                  <li key={p}>{glossaryTerms.render(p)}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {glossary?.length > 0 && (
        <section aria-labelledby="adapt-glossary">
          <H id="adapt-glossary">Glosario</H>
          <ul className="glossary">
            {glossary.map((t) => (
              <li key={t.term}>
                <details>
                  <summary>{t.term}</summary>
                  <div className="glossary-definition">
                    <p>{t.definition}</p>
                    {t.example && <p className="glossary-example">Ejemplo: {t.example}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
      {plain?.simplified && (
        <section aria-labelledby="adapt-plain">
          <H id="adapt-plain">Lectura fácil</H>
          <p className="plain-text">{glossaryTerms.render(plain.simplified)}</p>
          <details>
            <summary>Ver el texto original</summary>
            <p className="plain-text">{plain.original}</p>
          </details>
        </section>
      )}
      {pictogramText && (
        <section aria-labelledby="adapt-pictos">
          <H id="adapt-pictos">Apoyo con pictogramas</H>
          <Switch
            icon={Shapes}
            label="Mostrar pictogramas"
            description="Añade un pictograma de ARASAAC sobre las palabras principales."
            checked={showPictograms}
            onChange={setShowPictograms}
          />
          {showPictograms ? <PictogramText text={pictogramText} /> : <p>{pictogramText}</p>}
        </section>
      )}
      {altTexts?.length > 0 && (
        <section aria-labelledby="adapt-images">
          <H id="adapt-images">Descripción de imágenes</H>
          {altTexts.map((a) => (
            <div className="image-description" key={a.name}>
              <Sub>{a.short}</Sub>
              <p>{a.long}</p>
              {a.dataPoints?.length > 0 && (
                <ul>
                  {a.dataPoints.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/** Carga y muestra los apoyos publicados de un material. */
export function MaterialAdaptations({ materialId, defaultPictograms = false }) {
  const { state, data, error } = useAdaptations(materialId);
  if (state === 'loading') return <p role="status">Cargando los apoyos de clase…</p>;
  if (state === 'error') return <p role="alert">{error}</p>;
  return (
    <AdaptationsView
      key={materialId}
      published={data?.published}
      defaultPictograms={defaultPictograms}
    />
  );
}
