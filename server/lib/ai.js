import { GoogleGenAI } from '@google/genai';
import { toJSONSchema } from 'zod/v4';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { prompts } from './prompts.js';
import { demo } from './demo.js';
import {
  altTextOutput,
  glossaryOutput,
  gradeOutput,
  plainOutput,
  summaryOutput,
} from './schemas.js';

export const MODEL = 'claude-opus-5-5';

export class AiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function translateError(error) {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.AuthenticationError) {
    return new AiError(
      502,
      'ai_auth',
      'La clave de la API de IA no es válida. Revisa el archivo .env.',
    );
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AiError(
      503,
      'ai_busy',
      'El servicio de IA está ocupado. Intenta de nuevo en un minuto.',
    );
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new AiError(502, 'ai_bad_request', 'El servicio de IA no pudo procesar este contenido.');
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiError(
      503,
      'ai_offline',
      'No hay conexión con el servicio de IA. Revisa tu conexión.',
    );
  }
  if (error instanceof Anthropic.APIError) {
    return new AiError(
      502,
      'ai_error',
      'El servicio de IA respondió con un error. Intenta de nuevo.',
    );
  }
  return new AiError(500, 'internal', 'Ocurrió un error inesperado al generar la sugerencia.');
}

/**
 * Servicio de IA. Sin cliente responde en modo demo.
 * Todas las salidas son borradores que el docente debe revisar.
 */
export function createAiService({ client, gemini, geminiModel = 'gemini-3.1-flash-lite' } = {}) {
  const mode = gemini ? 'gemini' : client ? 'claude' : 'demo';

  async function run(task, schema, input, content) {
    if (mode === 'demo') return { ...demo[task](input), source: 'demo', requiresReview: true };
    try {
      const prompt = prompts[task];
      if (gemini) {
        const parts = [{ text: prompt.user(input) }];
        if (task === 'altText') {
          // Gemini accepts PNG, JPEG and WebP. The image panel converts GIFs before upload.
          if (input.mediaType === 'image/gif') {
            throw new AiError(
              400,
              'image_format',
              'Convierte el GIF a PNG o JPEG antes de enviarlo.',
            );
          }
          parts.unshift({ inlineData: { mimeType: input.mediaType, data: input.imageBase64 } });
        }
        const response = await gemini.models.generateContent({
          model: geminiModel,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction: prompt.system,
            responseMimeType: 'application/json',
            responseJsonSchema: toJSONSchema(schema, { target: 'draft-7', io: 'input' }),
          },
        });
        let parsed;
        try {
          parsed = schema.safeParse(JSON.parse(response.text));
        } catch {
          throw new AiError(502, 'ai_incomplete', 'La IA no devolvió una respuesta JSON completa.');
        }
        if (!parsed.success) {
          throw new AiError(
            502,
            'ai_incomplete',
            'La respuesta de la IA no tiene el formato esperado.',
          );
        }
        return { ...parsed.data, source: 'gemini', requiresReview: true };
      }
      const response = await client.beta.messages.parse({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        // Calificar debe tardar segundos: la consigna y la rúbrica acotan bien la tarea.
        output_config: {
          effort: task === 'grade' ? 'low' : 'medium',
          format: betaZodOutputFormat(schema),
        },
        system: prompt.system,
        messages: [{ role: 'user', content: content ?? prompt.user(input) }],
      });
      if (response.stop_reason === 'refusal') {
        throw new AiError(
          502,
          'ai_refusal',
          'La IA no generó una sugerencia para este contenido. Escribe la versión manualmente.',
        );
      }
      if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
        throw new AiError(
          502,
          'ai_incomplete',
          'La respuesta de la IA llegó incompleta. Intenta de nuevo.',
        );
      }
      return { ...response.parsed_output, source: 'claude', requiresReview: true };
    } catch (error) {
      if (gemini && !(error instanceof AiError)) {
        if (error.status === 429) {
          throw new AiError(
            503,
            'ai_busy',
            'Se alcanzó el límite de Gemini. Intenta de nuevo más tarde.',
          );
        }
        if ([401, 403].includes(error.status)) {
          throw new AiError(502, 'ai_auth', 'Revisa la clave y el acceso a Gemini.');
        }
        throw new AiError(502, 'ai_error', 'Gemini no pudo procesar este contenido.');
      }
      throw translateError(error);
    }
  }

  /**
   * Nota propuesta para una entrega. Ajusta la respuesta a la rúbrica: mismos criterios,
   * en el mismo orden, sin pasar de sus puntos, y el total como suma de los criterios.
   */
  async function grade(input) {
    const raw = await run('grade', gradeOutput, input);
    const clamp = (value, max) =>
      Math.min(max, Math.max(0, Math.round((Number(value) || 0) * 2) / 2));
    const criteria = input.rubric.map((item, i) => {
      const proposed =
        raw.criteria.find((c) => c.criterion.trim() === item.criterion.trim()) ?? raw.criteria[i];
      return {
        criterion: item.criterion,
        points: item.points,
        score: clamp(proposed?.score, item.points),
        comment: proposed?.comment?.trim() ?? '',
      };
    });
    const score = criteria.length
      ? Math.round(criteria.reduce((sum, c) => sum + c.score, 0) * 100) / 100
      : clamp(raw.score, input.maxPoints);
    return {
      score,
      criteria,
      feedback: raw.feedback.trim(),
      source: raw.source,
      requiresReview: true,
    };
  }

  return {
    mode,
    grade,
    summary: (input) => run('summary', summaryOutput, input),
    glossary: (input) => run('glossary', glossaryOutput, input),
    plain: async (input) => ({ original: input.text, ...(await run('plain', plainOutput, input)) }),
    altText: (input) =>
      run('altText', altTextOutput, input, [
        {
          type: 'image',
          source: { type: 'base64', media_type: input.mediaType, data: input.imageBase64 },
        },
        { type: 'text', text: prompts.altText.user(input) },
      ]),
  };
}

export function createDefaultAiService(env = process.env) {
  const provider =
    env.AI_PROVIDER?.trim() ||
    (env.AI_MODE === 'demo' || !env.ANTHROPIC_API_KEY ? 'demo' : 'claude');
  switch (provider) {
    case 'demo':
      return createAiService();
    case 'claude':
      return createAiService({ client: new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) });
    case 'gemini':
      if (!env.GEMINI_API_KEY) throw new Error('AI_PROVIDER=gemini requiere GEMINI_API_KEY.');
      return createAiService({
        gemini: new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }),
        geminiModel: env.GEMINI_MODEL?.trim() || undefined,
      });
    default:
      throw new Error('AI_PROVIDER debe ser claude, gemini o demo.');
  }
}
