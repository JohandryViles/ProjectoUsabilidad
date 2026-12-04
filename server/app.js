import express from 'express';
import { AiError } from './lib/ai.js';
import {
  adaptationsInput,
  altTextInput,
  MATERIAL_FILE_TYPES,
  MATERIAL_ID,
  materialInput,
  MAX_MATERIAL_BYTES,
  summaryInput,
  textInput,
  transcriptInput,
} from './lib/schemas.js';
import { toTxt, toVtt } from './lib/vtt.js';
import { fromDemoHeader } from './lib/auth.js';
import { materiaOf, registerCourseRoutes } from './course.js';
import {
  asyncRoute,
  isTeacher,
  rateLimit,
  requireTeacher,
  sendError,
  validate,
} from './lib/http.js';

/**
 * Lee `Authorization: Bearer <token>`, lo valida con el servicio de auth y deja el
 * usuario (con su rol) en `req.user`. Sin token, `req.user` es el usuario anónimo
 * del servicio (null cuando hay cuentas reales).
 */
function authenticate(auth) {
  return async (req, res, next) => {
    try {
      const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
      if (!match) {
        // Solo en modo local (sin cuentas): la cuenta de ejemplo elegida en el navegador.
        const demo = auth.acceptsDemoUser ? fromDemoHeader(req.get('x-demo-user')) : null;
        req.user = demo ?? auth.anonymous ?? null;
        return next();
      }
      req.user = await auth.verify(match[1]);
      if (!req.user) {
        return sendError(
          res,
          401,
          'invalid_token',
          'Tu sesión expiró o no es válida. Vuelve a iniciar sesión.',
        );
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createApp({ ai, pictos, store, auth, aiRateLimit } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, mode: ai.mode }));

  app.use('/api', authenticate(auth));

  // --- IA: todas las respuestas son borradores para revisión docente ---------
  const ai_ = express.Router();
  ai_.use(requireTeacher);
  ai_.use(rateLimit(aiRateLimit));
  const aiRoute = (schema, task) =>
    asyncRoute(async (req, res) => {
      const input = validate(schema, req.body, res);
      if (input) res.json(await ai[task](input));
    });
  ai_.post('/summary', aiRoute(summaryInput, 'summary'));
  ai_.post('/glossary', aiRoute(textInput, 'glossary'));
  ai_.post('/plain-language', aiRoute(textInput, 'plain'));
  ai_.post('/alt-text', aiRoute(altTextInput, 'altText'));
  app.use('/api/ai', ai_);

  // --- Pictogramas ARASAAC ---------------------------------------------------
  app.get(
    '/api/pictograms',
    asyncRoute(async (req, res) => {
      const input = validate(textInput, { text: String(req.query.text ?? '') }, res);
      if (input) res.json(await pictos.forText(input.text));
    }),
  );

  // --- Transcripciones y subtítulos -------------------------------------------
  app.get(
    '/api/transcripts',
    asyncRoute(async (_req, res) => res.json({ transcripts: await store.listTranscripts() })),
  );
  app.post(
    '/api/transcripts',
    asyncRoute(async (req, res) => {
      const input = validate(transcriptInput, req.body, res);
      if (input) res.status(201).json(await store.createTranscript(input));
    }),
  );
  const findTranscript = async (req, res) => {
    const transcript = await store.getTranscript(req.params.id);
    if (!transcript) sendError(res, 404, 'not_found', 'No encontramos esa transcripción.');
    return transcript;
  };
  app.get(
    '/api/transcripts/:id',
    asyncRoute(async (req, res) => {
      const transcript = await findTranscript(req, res);
      if (transcript) res.json(transcript);
    }),
  );
  app.put(
    '/api/transcripts/:id',
    asyncRoute(async (req, res) => {
      const input = validate(transcriptInput, req.body, res);
      if (!input) return;
      const updated = await store.updateTranscript(req.params.id, input);
      if (!updated) return sendError(res, 404, 'not_found', 'No encontramos esa transcripción.');
      res.json(updated);
    }),
  );
  for (const [format, type, render] of [
    ['vtt', 'text/vtt', toVtt],
    ['txt', 'text/plain', toTxt],
  ]) {
    app.get(
      `/api/transcripts/:id/${format}`,
      asyncRoute(async (req, res) => {
        const transcript = await findTranscript(req, res);
        if (!transcript) return;
        const name = (transcript.title || 'transcripcion')
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .replace(/[^\w-]+/g, '-')
          .toLowerCase();
        res.type(`${type}; charset=utf-8`);
        res.attachment(`${name}.${format}`);
        res.send(render(transcript.segments, { title: transcript.title }));
      }),
    );
  }

  // --- Materiales de clase -----------------------------------------------------
  // Leer es abierto, como las transcripciones y las adaptaciones publicadas: es
  // contenido del curso. Crear, editar, subir archivos y borrar es solo docente.
  const findMaterial = async (req, res) => {
    const material = MATERIAL_ID.test(req.params.id)
      ? await store.getMaterial(req.params.id)
      : null;
    if (!material) sendError(res, 404, 'not_found', 'No encontramos ese material.');
    return material;
  };
  const imageWithoutAlt = (res, type, alt) => {
    if (!type?.startsWith('image/') || alt?.trim()) return false;
    sendError(
      res,
      400,
      'invalid_input',
      'Escribe una descripción breve de la imagen para quien no puede verla.',
      'fileAlt',
    );
    return true;
  };

  /**
   * Valida un material y resuelve su materia: la elegida debe existir y, si no se
   * eligió ninguna, se usa la que tenga el nombre de la asignatura.
   */
  async function validateMaterial(req, res) {
    const input = validate(materialInput, req.body, res);
    if (!input) return null;
    const materias = await store.listMaterias();
    if (input.materiaId && !materias.some((m) => m.id === input.materiaId)) {
      sendError(res, 400, 'invalid_input', 'Elige una materia de la lista.', 'materiaId');
      return null;
    }
    const materiaId = input.materiaId ?? materiaOf(input, materias);
    return { ...input, materiaId: materiaId === 'sin-materia' ? null : materiaId };
  }

  app.get(
    '/api/materials',
    asyncRoute(async (_req, res) => res.json({ materials: await store.listMaterials() })),
  );
  app.post(
    '/api/materials',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const input = await validateMaterial(req, res);
      if (input)
        res.status(201).json(await store.createMaterial(input, { createdBy: req.user.id }));
    }),
  );
  app.get(
    '/api/materials/:id',
    asyncRoute(async (req, res) => {
      const material = await findMaterial(req, res);
      if (material) res.json(material);
    }),
  );
  app.put(
    '/api/materials/:id',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const material = await findMaterial(req, res);
      if (!material) return;
      const input = await validateMaterial(req, res);
      if (!input || imageWithoutAlt(res, material.file?.type, input.fileAlt)) return;
      res.json(await store.updateMaterial(material.id, input));
    }),
  );
  app.delete(
    '/api/materials/:id',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const material = await findMaterial(req, res);
      if (!material) return;
      await store.deleteMaterial(material.id);
      res.status(204).end();
    }),
  );
  app.get(
    '/api/materials/:id/file',
    asyncRoute(async (req, res) => {
      const file = MATERIAL_ID.test(req.params.id)
        ? await store.readMaterialFile(req.params.id)
        : null;
      if (!file) return sendError(res, 404, 'not_found', 'Este material no tiene archivo.');
      res.type(file.type);
      res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
      res.set('Cache-Control', 'private, max-age=3600');
      res.send(file.buffer);
    }),
  );
  // El archivo viaja en bruto (no en base64) para aprovechar el límite de 4,5 MB del
  // cuerpo en Vercel. El nombre original llega codificado en X-File-Name.
  app.put(
    '/api/materials/:id/file',
    requireTeacher,
    express.raw({ type: () => true, limit: MAX_MATERIAL_BYTES }),
    asyncRoute(async (req, res) => {
      const material = await findMaterial(req, res);
      if (!material) return;
      const type = (req.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!MATERIAL_FILE_TYPES.includes(type) || !Buffer.isBuffer(req.body)) {
        return sendError(
          res,
          400,
          'invalid_input',
          'Formato no admitido. Sube un PDF o una imagen PNG, JPG o WEBP.',
          'file',
        );
      }
      if (!req.body.length) {
        return sendError(res, 400, 'invalid_input', 'El archivo está vacío.', 'file');
      }
      if (imageWithoutAlt(res, type, material.fileAlt)) return;
      let name = 'archivo';
      try {
        name =
          decodeURIComponent(req.get('x-file-name') ?? '')
            .trim()
            .slice(0, 200) || name;
      } catch {
        // Un nombre mal codificado no impide guardar el archivo.
      }
      res.json(await store.saveMaterialFile(material.id, { buffer: req.body, type, name }));
    }),
  );

  // --- Adaptaciones por material (borrador del docente / versión publicada) ---
  app.get(
    '/api/materials/:id/adaptations',
    asyncRoute(async (req, res) => {
      const record = await store.getAdaptations(req.params.id);
      // El docente ve el borrador; el resto solo recibe lo aprobado (RF-12, RF-13).
      if (isTeacher(req)) return res.json(record ?? { draft: null, published: null });
      res.json({ published: record?.published ?? null });
    }),
  );
  app.put(
    '/api/materials/:id/adaptations',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const input = validate(adaptationsInput, req.body, res);
      if (!input) return;
      const { status, ...content } = input;
      const previous = (await store.getAdaptations(req.params.id)) ?? {};
      const version = {
        ...content,
        approvedAt: status === 'approved' ? new Date().toISOString() : undefined,
      };
      const saved = await store.saveAdaptations(req.params.id, {
        draft: version,
        published: status === 'approved' ? version : (previous.published ?? null),
      });
      res.json(saved);
    }),
  );

  registerCourseRoutes(app, { store, ai, aiRateLimit });

  app.use('/api', (_req, res) => sendError(res, 404, 'not_found', 'Ruta de la API no encontrada.'));

  app.use((error, _req, res, _next) => {
    if (error instanceof AiError) return sendError(res, error.status, error.code, error.message);
    if (error.type === 'entity.too.large') {
      // El JSON admite 8 MB por las imágenes en base64 (5 MB de imagen); los archivos
      // de material, 4 MB.
      const mb = error.limit === MAX_MATERIAL_BYTES ? 4 : 5;
      return sendError(
        res,
        413,
        'too_large',
        `El archivo es demasiado grande. El límite es ${mb} MB.`,
      );
    }
    if (error.type === 'entity.parse.failed') {
      return sendError(res, 400, 'invalid_json', 'La solicitud no tiene un formato válido.');
    }
    console.error(error);
    sendError(res, 500, 'internal', 'Ocurrió un error inesperado en el servidor.');
  });

  return app;
}
