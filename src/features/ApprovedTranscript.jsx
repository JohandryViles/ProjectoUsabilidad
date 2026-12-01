import { useEffect, useId, useState } from 'react';
import { api, fileUrl } from '../api/client.js';
import { Download } from '../components/icons.jsx';

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Transcripción de la clase para estudiantes: solo las versiones que el docente
 * aprobó, con descarga en texto y en subtítulos (RF-01, RF-05, RF-10).
 */
export function ApprovedTranscript({ materialId }) {
  const id = useId();
  const [list, setList] = useState({ state: 'loading', items: [], error: '' });
  const [selectedId, setSelectedId] = useState('');
  const [transcript, setTranscript] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api('/transcripts')
      .then(
        ({ transcripts }) => active && setList({ state: 'ready', items: transcripts, error: '' }),
      )
      .catch((cause) => active && setList({ state: 'error', items: [], error: cause.message }));
    return () => {
      active = false;
    };
  }, []);

  const approved = list.items.filter(
    (item) => item.status === 'approved' && item.materialId === materialId,
  );
  const currentId = approved.some((t) => t.id === selectedId)
    ? selectedId
    : (approved[0]?.id ?? '');

  useEffect(() => {
    let active = true;
    if (!currentId) return undefined;
    api(`/transcripts/${encodeURIComponent(currentId)}`)
      .then((item) => {
        if (!active) return;
        setTranscript(item);
        setError('');
      })
      .catch((cause) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [currentId]);

  const shown = transcript?.id === currentId ? transcript : null;

  if (list.state === 'loading') return <p role="status">Cargando la transcripción…</p>;
  if (list.state === 'error') return <p role="alert">{list.error}</p>;
  if (!approved.length) {
    return <p role="status">Todavía no hay una transcripción aprobada para esta clase.</p>;
  }

  return (
    <div className="transcript-view">
      {approved.length > 1 && (
        <div className="field narrow-field">
          <label htmlFor={`${id}-version`}>Versión aprobada</label>
          <select
            id={`${id}-version`}
            value={currentId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {approved.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title || 'Clase'} · {new Date(item.updatedAt).toLocaleDateString('es')}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!shown && !error && <p role="status">Cargando la transcripción aprobada…</p>}
      {shown && (
        <>
          <ol className="student-transcript" aria-label="Texto de la clase">
            {shown.segments.map((segment, index) => (
              <li key={`${segment.start}-${index}`}>
                <span className="transcript-time">{clock(Math.floor(segment.start))}</span>
                <p>
                  {segment.speaker && <strong>{segment.speaker}: </strong>}
                  {segment.text}
                </p>
              </li>
            ))}
          </ol>
          <div className="tool-actions">
            <a
              className="button secondary"
              href={fileUrl(`/transcripts/${encodeURIComponent(shown.id)}/txt`)}
            >
              <Download size={16} /> Descargar texto
            </a>
            <a
              className="button secondary"
              href={fileUrl(`/transcripts/${encodeURIComponent(shown.id)}/vtt`)}
            >
              <Download size={16} /> Descargar subtítulos
            </a>
          </div>
        </>
      )}
    </div>
  );
}
