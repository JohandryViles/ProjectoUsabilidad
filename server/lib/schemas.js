import * as z from 'zod/v4';

export const MAX_TEXT = 20000;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const text = z
  .string({ error: 'Escribe o pega el texto del material.' })
  .trim()
  .min(20, 'El texto es muy corto. Escribe al menos 20 caracteres.')
  .max(MAX_TEXT, `El texto supera ${MAX_TEXT} caracteres. Divídelo en partes más cortas.`);

// --- Entradas ------------------------------------------------------------

export const summaryInput = z.object({
  text,
  title: z.string().trim().max(200).optional(),
});

export const textInput = z.object({ text });

export const altTextInput = z
  .object({
    imageBase64: z.string({ error: 'Selecciona una imagen.' }).min(1, 'Selecciona una imagen.'),
    mediaType: z.enum(IMAGE_TYPES, {
      error: 'Formato no admitido. Usa una imagen PNG, JPG, WEBP o GIF.',
    }),
    context: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    const bytes = Math.floor((value.imageBase64.replace(/=+$/, '').length * 3) / 4);
    if (bytes > MAX_IMAGE_BYTES) {
      ctx.addIssue({
        code: 'custom',
        path: ['imageBase64'],
        message: 'La imagen pesa más de 5 MB. Elige una imagen más liviana o redúcela.',
      });
    }
  });

const segment = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().trim().min(1).max(2000),
  speaker: z.string().trim().max(60).optional(),
});

export const transcriptInput = z.object({
  title: z.string().trim().max(200).optional(),
  materialId: z.string().trim().max(100).optional(),
  segments: z
    .array(segment, { error: 'La transcripción no tiene frases.' })
    .min(1, 'La transcripción no tiene frases. Inicia la captura y habla antes de guardar.')
    .max(5000),
  status: z.enum(['draft', 'approved']).optional(),
});

// --- Materiales de clase ---------------------------------------------------

export const MATERIAL_KINDS = ['Lectura', 'Video', 'Actividad'];
export const MATERIAL_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
export const MAX_MATERIAL_BYTES = 4 * 1024 * 1024;
export const MATERIAL_ID = /^[a-z0-9-]{1,64}$/i;

function isWebUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const optionalText = (max, message) => z.string().trim().max(max, message).optional().default('');

export const materialInput = z.object({
  title: z
    .string({ error: 'Escribe el título del material.' })
    .trim()
    .min(3, 'El título necesita al menos 3 caracteres.')
    .max(120, 'El título admite hasta 120 caracteres.'),
  subject: z
    .string({ error: 'Escribe la asignatura.' })
    .trim()
    .min(2, 'Escribe la asignatura (al menos 2 caracteres).')
    .max(80, 'La asignatura admite hasta 80 caracteres.'),
  kind: z.enum(MATERIAL_KINDS, { error: 'Elige si es una lectura, un video o una actividad.' }),
  description: optionalText(400, 'La descripción admite hasta 400 caracteres.'),
  body: optionalText(
    MAX_TEXT,
    `El texto supera ${MAX_TEXT} caracteres. Divídelo en dos materiales.`,
  ),
  videoUrl: optionalText(500, 'El enlace es demasiado largo.').refine(
    (value) => value === '' || isWebUrl(value),
    'Pega un enlace que empiece por http:// o https://.',
  ),
  fileAlt: optionalText(300, 'La descripción breve admite hasta 300 caracteres.'),
  fileDescription: optionalText(2000, 'La descripción detallada admite hasta 2000 caracteres.'),
});

export const adaptationsInput = z.object({
  status: z.enum(['draft', 'approved']),
  summary: z.unknown().optional(),
  glossary: z.unknown().optional(),
  plain: z.unknown().optional(),
  altTexts: z.unknown().optional(),
  pictogramText: z.string().max(MAX_TEXT).optional(),
});

// --- Salidas estructuradas de la IA (JSON Schema simple) ---------------------

export const summaryOutput = z.object({
  sections: z.array(z.object({ heading: z.string(), points: z.array(z.string()) })),
  keyIdeas: z.array(z.string()),
});

export const glossaryOutput = z.object({
  terms: z.array(z.object({ term: z.string(), definition: z.string(), example: z.string() })),
});

export const plainOutput = z.object({
  simplified: z.string(),
  changes: z.array(z.string()),
});

export const altTextOutput = z.object({
  kind: z.enum(['foto', 'grafico', 'diagrama', 'ilustracion', 'captura', 'otro']),
  short: z.string(),
  long: z.string(),
  dataPoints: z.array(z.string()),
});

export function firstIssue(error) {
  const issue = error.issues[0];
  return { message: issue.message, field: issue.path.join('.') || undefined };
}
