import { useId } from 'react';
import { Download, ExternalLink, Video } from '../components/icons.jsx';
import { isAudioUrl, isVideoFileUrl, videoEmbedUrl } from '../data/materials.js';

/**
 * Contenido del material tal como lo publicó el docente: el PDF dentro de la página,
 * la imagen con su texto alternativo, el video insertado y el texto de la clase.
 * `renderText` marca los términos del glosario publicado (RF-16).
 */
export function MaterialViewer({ material, renderText = (text) => text, headingLevel = 2 }) {
  const id = useId();
  const H = `h${headingLevel}`;
  const { file, videoUrl, body, title } = material;
  const isAudio = isAudioUrl(videoUrl);
  const isVideoFile = !isAudio && isVideoFileUrl(videoUrl);
  const embed = videoUrl && !isAudio ? videoEmbedUrl(videoUrl) : null;
  const paragraphs = (body ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const empty = !file && !videoUrl && !paragraphs.length;

  return (
    <div className="material-viewer">
      {file?.type === 'application/pdf' && (
        <section className="viewer-block" aria-labelledby={`${id}-pdf`}>
          <H id={`${id}-pdf`} className="viewer-title">
            Documento
          </H>
          <iframe className="pdf-frame" src={file.url} title={`Documento PDF: ${title}`} />
          <div className="viewer-links">
            <a className="button secondary" href={file.url} target="_blank" rel="noreferrer">
              <ExternalLink size={16} /> Abrir en otra pestaña
            </a>
            <a className="button secondary" href={file.url} download={file.name}>
              <Download size={16} /> Descargar PDF
            </a>
          </div>
        </section>
      )}

      {file?.type?.startsWith('image/') && (
        <section className="viewer-block" aria-labelledby={`${id}-image`}>
          <H id={`${id}-image`} className="viewer-title">
            Imagen
          </H>
          <img className="material-image" src={file.url} alt={material.fileAlt} />
          {material.fileDescription && (
            <details className="long-description">
              <summary>Descripción detallada de la imagen</summary>
              <p className="plain-text">{material.fileDescription}</p>
            </details>
          )}
        </section>
      )}

      {isAudio && (
        <section className="viewer-block" aria-labelledby={`${id}-audio`}>
          <H id={`${id}-audio`} className="viewer-title">
            Audio
          </H>
          <audio className="material-audio" controls preload="metadata" src={videoUrl}>
            Tu navegador no puede reproducir este audio. Descárgalo con el botón de abajo.
          </audio>
          {paragraphs.length > 0 && (
            <p className="field-hint">La transcripción está debajo, en el texto de la clase.</p>
          )}
          <div className="viewer-links">
            <a className="button secondary" href={videoUrl} download>
              <Download size={16} /> Descargar el audio
            </a>
          </div>
        </section>
      )}

      {videoUrl && !isAudio && (
        <section className="viewer-block" aria-labelledby={`${id}-video`}>
          <H id={`${id}-video`} className="viewer-title">
            Video
          </H>
          {isVideoFile ? (
            <div className="video-frame">
              <video controls preload="metadata" src={videoUrl}>
                Tu navegador no puede reproducir este video. Ábrelo en otra pestaña.
              </video>
            </div>
          ) : embed ? (
            <div className="video-frame">
              <iframe
                src={embed}
                title={`Video: ${title}`}
                loading="lazy"
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
          ) : (
            <p>Este video está en otra página.</p>
          )}
          <div className="viewer-links">
            <a className="button secondary" href={videoUrl} target="_blank" rel="noreferrer">
              {embed ? <ExternalLink size={16} /> : <Video size={16} />} Abrir el video en otra
              pestaña
            </a>
          </div>
        </section>
      )}

      {paragraphs.length > 0 && (
        <section className="viewer-block reading" aria-labelledby={`${id}-text`}>
          <H id={`${id}-text`} className="viewer-title">
            Texto de la clase
          </H>
          {paragraphs.map((paragraph, i) => (
            <p key={i}>{renderText(paragraph)}</p>
          ))}
        </section>
      )}

      {empty && <p className="empty-note">Este material todavía no tiene contenido.</p>}
    </div>
  );
}
