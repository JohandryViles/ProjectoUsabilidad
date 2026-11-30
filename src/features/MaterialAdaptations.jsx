import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { Switch } from '../components/Switch.jsx';
import { BookOpen, Shapes } from '../components/icons.jsx';
import { PictogramText } from './PictogramView.jsx';

/**
 * Reemplaza menciones exactas de términos del glosario en un texto por botones
 * interactivos que abren el popover emergente accesible (RF-16, WCAG 1.4.13).
 */
function renderWithGlossaryButtons(text, glossary, onSelectTerm, activeTerm) {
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
 * Vista de estudiante: muestra solo las adaptaciones aprobadas por el docente
 * (RF-03, RF-15, RF-16, RF-17). Si no hay servidor o nada aprobado, no muestra nada.
 */
export function MaterialAdaptations({ materialId, defaultPictograms = false }) {
  const [published, setPublished] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [showPictograms, setShowPictograms] = useState(defaultPictograms);

  // RF-16: Término activo para el popover emergente y referencia para foco
  const [activeTerm, setActiveTerm] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  function handleSelectTerm(termObj, buttonElement) {
    if (activeTerm?.term === termObj.term) {
      setActiveTerm(null);
      triggerRef.current = null;
    } else {
      triggerRef.current = buttonElement;
      setActiveTerm(termObj);
    }
  }

  function handleClosePopover() {
    setActiveTerm(null);
    triggerRef.current?.focus();
    triggerRef.current = null;
  }

  useEffect(() => {
    if (!activeTerm) return;
    popoverRef.current?.focus();
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleClosePopover();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeTerm]);

  useEffect(() => {
    let active = true;
    setPublished(null);
    setLoadState('loading');
    setLoadError('');
    api(`/materials/${encodeURIComponent(materialId)}/adaptations`, { timeoutMs: 8000 })
      .then((data) => {
        if (!active) return;
        setPublished(data.published);
        setLoadState('ready');
      })
      .catch((error) => {
        if (!active) return;
        setPublished(null);
        setLoadError(error.message);
        setLoadState('error');
      });
    return () => {
      active = false;
    };
  }, [materialId]);

  if (!published) {
    if (loadState === 'loading') return <p role="status">Cargando los apoyos de clase…</p>;
    if (loadState === 'error') return <p role="alert">{loadError}</p>;
    return <p role="status">Todavía no hay apoyos aprobados para esta clase.</p>;
  }
  const { summary, glossary, plain, altTexts, pictogramText } = published;

  return (
    <div className="adaptations">
      {/* RF-16: Popover emergente accesible */}
      {activeTerm && (
        <div
          role="dialog"
          aria-label={`Definición de ${activeTerm.term}`}
          className="glossary-floating-popover"
          ref={popoverRef}
          tabIndex={-1}
        >
          <div className="glossary-popover-header">
            <span className="popover-label">
              <BookOpen size={16} /> Término del glosario
            </span>
            <h4>{activeTerm.term}</h4>
            <button
              type="button"
              className="popover-close-btn"
              onClick={handleClosePopover}
              aria-label="Cerrar definición (Escape)"
            >
              ✕
            </button>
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
      )}

      {summary?.sections?.length > 0 && (
        <section aria-labelledby="adapt-summary">
          <h3 id="adapt-summary">Resumen en lenguaje claro</h3>
          {summary.keyIdeas?.length > 0 && (
            <div className="key-ideas">
              <h4>Ideas principales</h4>
              <ul>
                {summary.keyIdeas.map((idea) => (
                  <li key={idea}>
                    {renderWithGlossaryButtons(idea, glossary, handleSelectTerm, activeTerm)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {summary.sections.map((s) => (
            <div key={s.heading}>
              <h4>{s.heading}</h4>
              <ul>
                {s.points.map((p) => (
                  <li key={p}>
                    {renderWithGlossaryButtons(p, glossary, handleSelectTerm, activeTerm)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {glossary?.length > 0 && (
        <section aria-labelledby="adapt-glossary">
          <h3 id="adapt-glossary">Glosario</h3>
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
          <h3 id="adapt-plain">Lectura fácil</h3>
          <p className="plain-text">
            {renderWithGlossaryButtons(plain.simplified, glossary, handleSelectTerm, activeTerm)}
          </p>
          <details>
            <summary>Ver el texto original</summary>
            <p>{plain.original}</p>
          </details>
        </section>
      )}
      {pictogramText && (
        <section aria-labelledby="adapt-pictos">
          <h3 id="adapt-pictos">Apoyo con pictogramas</h3>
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
          <h3 id="adapt-images">Descripción de imágenes</h3>
          {altTexts.map((a) => (
            <div className="image-description" key={a.name}>
              <h4>{a.short}</h4>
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
