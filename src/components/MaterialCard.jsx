import { AudioLines, Bookmark, BookOpen, Pencil, Play } from './icons.jsx';
import { formatDate, materialFormat } from '../data/materials.js';
import { materialHash } from '../hooks/useNavigation.js';

// Icono grande de la portada según el tipo de material (decorativo).
const COVER_ICONS = { Lectura: BookOpen, Video: Play, Audio: AudioLines, Actividad: Pencil };

/** Tarjeta de la biblioteca. Toda la tarjeta lleva al material; el marcador lo guarda. */
export function MaterialCard({ material, saved, toggleSave }) {
  const format = materialFormat(material);
  const Icon = format.icon;
  const CoverIcon = COVER_ICONS[material.kind] ?? Icon;
  return (
    <article className="material-card" data-kind={material.kind}>
      <div className="card-top">
        <CoverIcon className="card-cover-icon" size={52} strokeWidth={1.5} />
        <span className="format-chip">
          <Icon size={14} /> {format.label}
        </span>
        <button
          className={`save-button ${saved ? 'is-saved' : ''}`}
          aria-label={`Guardar material: ${material.title}`}
          aria-pressed={saved}
          onClick={() => toggleSave(material.id)}
        >
          <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <p className="subject-label">{material.subject}</p>
      <h3 className="card-title">
        <a href={materialHash(material.id)}>{material.title}</a>
      </h3>
      {material.description && <p className="card-desc">{material.description}</p>}
      <p className="card-meta">
        {material.kind} · {material.isExample ? 'Ejemplo' : formatDate(material.createdAt)}
      </p>
    </article>
  );
}
