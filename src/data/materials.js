import { SEED_MATERIALS } from '../../server/lib/seed-materials.js';
import { AlignLeft, AudioLines, FileText, ImageIcon, Video } from '../components/icons.jsx';

const PRIVATE_KEYS = ['filePath', 'fileType', 'fileName', 'createdBy'];

/**
 * Materiales de ejemplo con la misma forma que devuelve la API. Se muestran mientras
 * carga la biblioteca y cuando el servidor no responde, para que la app siga siendo
 * navegable sin conexión.
 */
export const exampleMaterials = SEED_MATERIALS.map((material) => ({
  ...Object.fromEntries(Object.entries(material).filter(([key]) => !PRIVATE_KEYS.includes(key))),
  file: null,
  hasText: Boolean(material.body),
}));

export const MATERIAL_KINDS = ['Lectura', 'Video', 'Audio', 'Actividad'];
export const MATERIAL_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
export const MAX_MATERIAL_BYTES = 4 * 1024 * 1024;

/** Formato principal de un material: decide el icono y la etiqueta de la tarjeta. */
export function materialFormat(material) {
  const type = material.file?.type ?? '';
  if (type === 'application/pdf') return { id: 'pdf', label: 'PDF', icon: FileText };
  if (type.startsWith('image/')) return { id: 'image', label: 'Imagen', icon: ImageIcon };
  if (isAudioUrl(material.videoUrl)) return { id: 'audio', label: 'Audio', icon: AudioLines };
  if (material.videoUrl) return { id: 'video', label: 'Video', icon: Video };
  return { id: 'text', label: 'Texto', icon: AlignLeft };
}

export function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Devuelve un mensaje en español si el archivo no se puede subir como material. */
export function validateMaterialFile(file) {
  if (!file) return '';
  if (!MATERIAL_FILE_TYPES.includes(file.type)) {
    return `«${file.name}» no se puede subir. Elige un PDF o una imagen PNG, JPG o WEBP.`;
  }
  if (file.size > MAX_MATERIAL_BYTES) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    return `«${file.name}» pesa ${mb} MB y el límite es 4 MB. Reduce el archivo o divídelo en partes.`;
  }
  return '';
}

// Extensiones que el navegador reproduce con <audio> o <video> sin salir de la página.
const AUDIO_EXTENSIONS = /\.(mp3|ogg|oga|opus|m4a|wav|aac)$/i;
const VIDEO_FILE_EXTENSIONS = /\.(mp4|webm|ogv)$/i;

/** Ruta de un enlace, también relativo (`/media/x.mp3`); cadena vacía si no es válido. */
function linkPath(url) {
  if (!url) return '';
  try {
    return new URL(url, 'https://incluaula.invalid').pathname;
  } catch {
    return '';
  }
}

/** El enlace apunta a un archivo de audio (MP3, OGG, M4A, WAV…). */
export const isAudioUrl = (url) => AUDIO_EXTENSIONS.test(linkPath(url));

/** El enlace apunta a un archivo de video (MP4, WEBM) que se reproduce con <video>. */
export const isVideoFileUrl = (url) => VIDEO_FILE_EXTENSIONS.test(linkPath(url));

/** Dirección para insertar un video de YouTube o Vimeo; null si no se puede insertar. */
export function videoEmbedUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^(www|m)\./, '');
  const parts = parsed.pathname.split('/').filter(Boolean);
  let youtubeId = null;
  if (host === 'youtu.be') youtubeId = parts[0];
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    youtubeId =
      parsed.pathname === '/watch'
        ? parsed.searchParams.get('v')
        : ['embed', 'shorts', 'live'].includes(parts[0])
          ? parts[1]
          : null;
  }
  if (youtubeId && /^[\w-]{6,20}$/.test(youtubeId)) {
    return `https://www.youtube-nocookie.com/embed/${youtubeId}`;
  }
  const vimeoId = ['vimeo.com', 'player.vimeo.com'].includes(host)
    ? parts.find((part) => /^\d+$/.test(part))
    : null;
  return vimeoId ? `https://player.vimeo.com/video/${vimeoId}` : null;
}
