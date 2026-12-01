import { api } from '../api/client.js';

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const SHORT_LIMIT = 125;

export const ALT_KIND = {
  foto: 'Fotografía',
  grafico: 'Gráfico',
  diagrama: 'Diagrama',
  ilustracion: 'Ilustración',
  captura: 'Captura de pantalla',
  otro: 'Otro',
};

/** Mensaje en español si la imagen no se puede describir; cadena vacía si es válida. */
export function validateImage(file) {
  if (!file) return 'Selecciona una imagen.';
  if (!IMAGE_TYPES.includes(file.type)) {
    return `El archivo «${file.name}» no es una imagen admitida. Elige un archivo PNG, JPG, WEBP o GIF.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    return `La imagen pesa ${mb} MB y el límite es 5 MB. Elige otra imagen o redúcela.`;
  }
  return '';
}

/** Reduce la imagen a JPEG de menos de 3 MB para enviarla a la IA. */
async function prepareImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('No se pudo preparar la imagen.');
    let scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    for (const quality of [0.92, 0.82, 0.7]) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size < 3_000_000) return blob;
      scale *= 0.75;
    }
    throw new Error('No se pudo reducir la imagen a menos de 3 MB.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * Pide a la IA una descripción de la imagen (RF-03, RF-11). Devuelve
 * `{ kind, short, long, dataPoints, source }`, siempre como propuesta para revisar.
 */
export async function describeImage(file, context) {
  const prepared = await prepareImage(file);
  return api('/ai/alt-text', {
    method: 'POST',
    body: {
      imageBase64: await readBase64(prepared),
      mediaType: prepared.type,
      context: context?.trim() || undefined,
    },
  });
}
