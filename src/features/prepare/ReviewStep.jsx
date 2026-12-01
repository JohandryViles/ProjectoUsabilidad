import { useApiAction } from '../../api/client.js';
import { Save } from '../../components/icons.jsx';
import { ApproveButton, ErrorMessage } from '../common.jsx';
import {
  AltTextEditor,
  altTextProblem,
  GlossaryEditor,
  PictogramEditor,
  PlainEditor,
  SummaryEditor,
} from '../editors.jsx';
import { SUPPORTS } from './SupportsStep.jsx';

/** Paso 3: cada propuesta editable, con su casilla «Incluir», y una sola publicación. */
export function ReviewStep({ material, results, onChange, onInclude, onPublish, announce }) {
  const ready = SUPPORTS.filter((s) => results[s.id]?.status === 'ready');
  const included = ready.filter((s) => results[s.id].include);
  const problems = included.flatMap((s) =>
    s.id === 'images' ? results.images.value.map(altTextProblem).filter(Boolean) : [],
  );
  if (
    included.some((s) => s.id === 'pictograms') &&
    results.pictograms.value.text.trim().length < 20
  ) {
    problems.push('El texto con pictogramas necesita al menos 20 caracteres.');
  }

  const publish = useApiAction(() => onPublish('approved', included));
  const draft = useApiAction(async () => {
    await onPublish('draft', included);
    announce('Borrador guardado. Los estudiantes todavía no lo ven.');
  });

  const count = included.length;
  const noun = count === 1 ? 'apoyo' : 'apoyos';

  return (
    <div className="step-body">
      {ready.map((support) => {
        const result = results[support.id];
        const headingId = `review-${support.id}`;
        return (
          <section key={support.id} className="review-block" aria-labelledby={headingId}>
            <div className="review-head">
              <h3 id={headingId}>{support.label}</h3>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={result.include}
                  onChange={(e) => onInclude(support.id, e.target.checked)}
                />
                Incluir al publicar
              </label>
            </div>
            {!result.include ? (
              <p className="field-hint">
                No se publicará. Marca la casilla para volver a incluirlo.
              </p>
            ) : support.id === 'summary' ? (
              <SummaryEditor value={result.value} onChange={(v) => onChange('summary', v)} />
            ) : support.id === 'glossary' ? (
              <GlossaryEditor
                value={result.value}
                onChange={(v) => onChange('glossary', v)}
                announce={announce}
              />
            ) : support.id === 'plain' ? (
              <PlainEditor value={result.value} onChange={(v) => onChange('plain', v)} />
            ) : support.id === 'pictograms' ? (
              <PictogramEditor value={result.value} onChange={(v) => onChange('pictograms', v)} />
            ) : (
              result.value.map((item, i) => (
                <AltTextEditor
                  key={item.name}
                  value={item}
                  onChange={(next) =>
                    onChange(
                      'images',
                      result.value.map((other, j) => (j === i ? next : other)),
                    )
                  }
                />
              ))
            )}
          </section>
        );
      })}

      <div className="publish-bar">
        <p>
          {count
            ? `Se publicarán ${count} ${noun} en «${material.title}». Hasta entonces, los estudiantes no ven nada nuevo.`
            : 'Marca al menos un apoyo para publicarlo.'}
        </p>
        {problems.length > 0 && <ErrorMessage>{problems[0]}</ErrorMessage>}
        <div className="step-actions">
          <ApproveButton
            label={`Publicar ${count} ${noun}`}
            question={`¿Publicar ${count} ${noun} para los estudiantes de «${material.title}»?`}
            disabled={!count || problems.length > 0 || publish.loading || draft.loading}
            onConfirm={() => publish.run()}
          />
          <button
            type="button"
            className="button secondary"
            disabled={!count || publish.loading || draft.loading}
            onClick={() => draft.run()}
          >
            <Save size={16} /> {draft.loading ? 'Guardando…' : 'Guardar borrador'}
          </button>
        </div>
        <ErrorMessage>{publish.error || draft.error}</ErrorMessage>
      </div>
    </div>
  );
}
