import express from 'express';
import {
  commentInput,
  entregaInput,
  gradeInput,
  MATERIAL_FILE_TYPES,
  MATERIAL_ID,
  materiaInput,
  MAX_MATERIAL_BYTES,
  returnInput,
} from './lib/schemas.js';
import {
  asyncRoute,
  isTeacher,
  rateLimit,
  requireTeacher,
  requireUser,
  sendError,
  validate,
} from './lib/http.js';

/**
 * Materias, entregas, calificaciones y comentarios (docs/tareas-api.md).
 *
 * Reglas de acceso:
 * - el estudiante solo ve y crea sus entregas, y ve la nota cuando está publicada;
 * - el docente ve todas, califica (a mano o con sugerencia de la IA) y devuelve;
 * - los comentarios se abren cuando la nota está publicada, para el docente y el dueño.
 */

const SIN_MATERIA = { id: 'sin-materia', name: 'Sin materia', description: '', color: 'rojo' };

const normalize = (text) =>
  String(text ?? '')
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

const round2 = (n) => Math.round(n * 100) / 100;
const isTask = (material) => Boolean(material?.acceptsSubmissions);
const isLate = (entrega, task) => Boolean(task?.dueAt && entrega.submittedAt > task.dueAt);

/** Materia de un material: la suya o la que coincide con su asignatura. */
export function materiaOf(material, materias) {
  if (material.materiaId && materias.some((m) => m.id === material.materiaId)) {
    return material.materiaId;
  }
  const bySubject = materias.find((m) => normalize(m.name) === normalize(material.subject));
  return bySubject?.id ?? SIN_MATERIA.id;
}

/** Forma pública de una entrega según quién la pide (ver docs/tareas-api.md). */
export function toPublicEntrega(entrega, task, { teacher }) {
  const hasGrade =
    entrega.score != null || Boolean(entrega.feedback) || entrega.criteria?.length > 0;
  const showGrade = hasGrade && (teacher || entrega.gradePublished);
  return {
    id: entrega.id,
    materialId: entrega.materialId,
    studentId: entrega.studentId,
    studentName: entrega.studentName,
    text: entrega.text,
    file: entrega.filePath
      ? {
          url: `/api/entregas/${entrega.id}/file`,
          type: entrega.fileType,
          name: entrega.fileName,
        }
      : null,
    status: entrega.status,
    late: isLate(entrega, task),
    submittedAt: entrega.submittedAt,
    updatedAt: entrega.updatedAt,
    grade: showGrade
      ? {
          score: entrega.score,
          maxPoints: task?.maxPoints ?? 10,
          feedback: entrega.feedback,
          criteria: entrega.criteria ?? [],
          source: entrega.gradeSource ?? 'manual',
          published: entrega.gradePublished,
          gradedAt: entrega.gradedAt,
        }
      : null,
    ...(teacher ? { aiDraft: entrega.aiDraft ?? null } : {}),
  };
}

/** Nota sobre 10 de una entrega con nota publicada; null si no la tiene. */
function scoreOutOf10(entrega, task) {
  if (!entrega.gradePublished || entrega.score == null || !task?.maxPoints) return null;
  return (entrega.score / task.maxPoints) * 10;
}

const average = (values) =>
  values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null;

export function registerCourseRoutes(app, { store, ai, aiRateLimit }) {
  const listTasks = async () => (await store.listMaterials()).filter(isTask);

  async function materiasWithMaterials() {
    const [materias, materials] = await Promise.all([store.listMaterias(), store.listMaterials()]);
    const grouped = new Map(materias.map((m) => [m.id, []]));
    grouped.set(SIN_MATERIA.id, []);
    for (const material of materials) grouped.get(materiaOf(material, materias)).push(material);
    const list = grouped.get(SIN_MATERIA.id).length ? [...materias, SIN_MATERIA] : materias;
    return list.map((materia) => ({ materia, materials: grouped.get(materia.id) }));
  }

  const publicMateria = ({ id, name, description, color }) => ({ id, name, description, color });

  // --- Materias -----------------------------------------------------------------
  app.get(
    '/api/materias',
    requireUser,
    asyncRoute(async (req, res) => {
      const teacher = isTeacher(req);
      const groups = await materiasWithMaterials();
      const entregas = await store.listEntregas(teacher ? {} : { studentId: req.user.id });
      const now = new Date().toISOString();
      const materias = groups.map(({ materia, materials }) => {
        const tasks = materials.filter(isTask);
        const taskIds = new Set(tasks.map((t) => t.id));
        const own = entregas.filter((e) => taskIds.has(e.materialId));
        const base = {
          ...publicMateria(materia),
          materialCount: materials.length,
          taskCount: tasks.length,
        };
        if (teacher) {
          return {
            ...base,
            toGrade: own.filter((e) => e.status === 'entregada').length,
            average: average(
              own
                .map((e) =>
                  scoreOutOf10(
                    e,
                    tasks.find((t) => t.id === e.materialId),
                  ),
                )
                .filter((v) => v != null),
            ),
          };
        }
        const pendingTasks = tasks.filter((t) => {
          const mine = own.find((e) => e.materialId === t.id);
          return !mine || mine.status === 'devuelta';
        });
        const nextDueAt =
          pendingTasks
            .map((t) => t.dueAt)
            .filter((d) => d && d >= now)
            .sort()[0] ?? null;
        return { ...base, pending: pendingTasks.length, nextDueAt };
      });
      res.json({ materias });
    }),
  );

  app.post(
    '/api/materias',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const input = validate(materiaInput, req.body, res);
      if (!input) return;
      const existing = await store.listMaterias();
      if (existing.some((m) => normalize(m.name) === normalize(input.name))) {
        return sendError(res, 409, 'duplicate', 'Ya hay una materia con ese nombre.', 'name');
      }
      res
        .status(201)
        .json(publicMateria(await store.createMateria(input, { createdBy: req.user.id })));
    }),
  );

  const findMateriaGroup = async (req, res) => {
    const group = (await materiasWithMaterials()).find((g) => g.materia.id === req.params.id);
    if (!group) sendError(res, 404, 'not_found', 'No encontramos esa materia.');
    return group;
  };

  app.get(
    '/api/materias/:id',
    requireUser,
    asyncRoute(async (req, res) => {
      const group = await findMateriaGroup(req, res);
      if (group) res.json({ materia: publicMateria(group.materia), materials: group.materials });
    }),
  );

  // Libro de calificaciones: una fila por estudiante que entregó algo en la materia.
  app.get(
    '/api/materias/:id/calificaciones',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const group = await findMateriaGroup(req, res);
      if (!group) return;
      const tasks = group.materials.filter(isTask);
      const all = await store.listEntregas();
      const students = new Map();
      for (const entrega of all) {
        const task = tasks.find((t) => t.id === entrega.materialId);
        if (!task) continue;
        const row = students.get(entrega.studentId) ?? {
          id: entrega.studentId,
          name: entrega.studentName || 'Estudiante',
          cells: {},
        };
        row.cells[task.id] = {
          entregaId: entrega.id,
          status: entrega.status,
          score: entrega.score,
          published: entrega.gradePublished,
          late: isLate(entrega, task),
        };
        students.set(entrega.studentId, row);
      }
      const rows = [...students.values()]
        .map((row) => ({
          ...row,
          average: average(
            tasks
              .filter((t) => row.cells[t.id]?.published && row.cells[t.id].score != null)
              .map((t) => (row.cells[t.id].score / t.maxPoints) * 10),
          ),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
      res.json({
        materia: publicMateria(group.materia),
        tasks: tasks.map(({ id, title, dueAt, maxPoints }) => ({ id, title, dueAt, maxPoints })),
        students: rows,
      });
    }),
  );

  // --- Entregas -------------------------------------------------------------------
  const findTask = async (req, res) => {
    const material = MATERIAL_ID.test(req.params.id)
      ? await store.getMaterial(req.params.id)
      : null;
    if (!material) {
      sendError(res, 404, 'not_found', 'No encontramos esa tarea.');
      return null;
    }
    if (!isTask(material)) {
      sendError(res, 400, 'not_a_task', 'Este material no recibe entregas.');
      return null;
    }
    return material;
  };

  const requireStudent = (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, 'unauthenticated', 'Inicia sesión para entregar la tarea.');
    }
    if (isTeacher(req)) {
      return sendError(
        res,
        403,
        'forbidden',
        'Las entregas las hacen los estudiantes. Usa «Vista estudiante» para ver cómo se ve.',
      );
    }
    next();
  };

  app.get(
    '/api/materials/:id/entregas',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const task = await findTask(req, res);
      if (!task) return;
      const entregas = await store.listEntregas({ materialId: task.id });
      res.json({
        entregas: entregas
          .map((e) => toPublicEntrega(e, task, { teacher: true }))
          .sort((a, b) => a.studentName.localeCompare(b.studentName, 'es')),
      });
    }),
  );

  app.get(
    '/api/materials/:id/mi-entrega',
    requireStudent,
    asyncRoute(async (req, res) => {
      const task = await findTask(req, res);
      if (!task) return;
      const [entrega] = await store.listEntregas({ materialId: task.id, studentId: req.user.id });
      res.json({ entrega: entrega ? toPublicEntrega(entrega, task, { teacher: false }) : null });
    }),
  );

  app.post(
    '/api/materials/:id/entregas',
    requireStudent,
    asyncRoute(async (req, res) => {
      const task = await findTask(req, res);
      if (!task) return;
      const input = validate(entregaInput, req.body, res);
      if (!input) return;
      const [previous] = await store.listEntregas({
        materialId: task.id,
        studentId: req.user.id,
      });
      if (previous?.status === 'calificada') {
        return sendError(
          res,
          409,
          'already_graded',
          'Esta tarea ya está calificada. Si quieres cambiar algo, escríbelo en los comentarios.',
        );
      }
      if (!input.text && !previous?.filePath && req.query.archivo !== '1') {
        return sendError(
          res,
          400,
          'invalid_input',
          'Escribe tu respuesta o adjunta un archivo antes de entregar.',
          'text',
        );
      }
      const entrega = await store.submitEntrega({
        materialId: task.id,
        studentId: req.user.id,
        studentName: req.user.nombre || req.user.email || 'Estudiante',
        text: input.text,
      });
      res.status(previous ? 200 : 201).json(toPublicEntrega(entrega, task, { teacher: false }));
    }),
  );

  app.get(
    '/api/mis-entregas',
    requireStudent,
    asyncRoute(async (req, res) => {
      const [entregas, tasks] = await Promise.all([
        store.listEntregas({ studentId: req.user.id }),
        listTasks(),
      ]);
      res.json({
        entregas: entregas.map((e) =>
          toPublicEntrega(
            e,
            tasks.find((t) => t.id === e.materialId),
            { teacher: false },
          ),
        ),
      });
    }),
  );

  /** Carga la entrega si quien pide es docente o su dueño; si no, responde 404. */
  const findEntrega = async (req, res) => {
    const entrega = /^[\w-]{1,64}$/.test(req.params.id)
      ? await store.getEntrega(req.params.id)
      : null;
    const allowed = entrega && (isTeacher(req) || entrega.studentId === req.user?.id);
    if (!allowed) {
      sendError(res, 404, 'not_found', 'No encontramos esa entrega.');
      return null;
    }
    const task = await store.getMaterial(entrega.materialId);
    return { entrega, task };
  };

  app.get(
    '/api/entregas/:id',
    requireUser,
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      res.json({
        entrega: toPublicEntrega(found.entrega, found.task, { teacher: isTeacher(req) }),
        task: found.task,
      });
    }),
  );

  app.put(
    '/api/entregas/:id/file',
    requireStudent,
    express.raw({ type: () => true, limit: MAX_MATERIAL_BYTES }),
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      if (found.entrega.status === 'calificada') {
        return sendError(res, 409, 'already_graded', 'Esta tarea ya está calificada.');
      }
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
      let name = 'archivo';
      try {
        name =
          decodeURIComponent(req.get('x-file-name') ?? '')
            .trim()
            .slice(0, 200) || name;
      } catch {
        // Un nombre mal codificado no impide guardar el archivo.
      }
      const saved = await store.saveEntregaFile(found.entrega.id, {
        buffer: req.body,
        type,
        name,
      });
      res.json(toPublicEntrega(saved, found.task, { teacher: false }));
    }),
  );

  app.get(
    '/api/entregas/:id/file',
    requireUser,
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      const file = await store.readEntregaFile(found.entrega.id);
      if (!file) return sendError(res, 404, 'not_found', 'Esta entrega no tiene archivo.');
      res.type(file.type);
      res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
      res.set('Cache-Control', 'private, no-store');
      res.send(file.buffer);
    }),
  );

  // --- Calificar ------------------------------------------------------------------
  app.post(
    '/api/entregas/:id/sugerencia',
    requireTeacher,
    rateLimit(aiRateLimit),
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      const { entrega, task } = found;
      if (!entrega.text.trim()) {
        return sendError(
          res,
          400,
          'no_text',
          'Esta entrega solo tiene un archivo y la IA solo califica texto. Califícala a mano.',
        );
      }
      const draft = await ai.grade({
        title: task.title,
        instructions: task.body,
        rubric: task.rubric ?? [],
        maxPoints: task.maxPoints,
        text: entrega.text,
      });
      const aiDraft = { ...draft, createdAt: new Date().toISOString() };
      await store.updateEntrega(entrega.id, { aiDraft });
      res.json(aiDraft);
    }),
  );

  app.put(
    '/api/entregas/:id/calificacion',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      const input = validate(gradeInput, req.body, res);
      if (!input) return;
      const { task } = found;
      const rubric = task.rubric ?? [];
      let criteria = [];
      let score = input.score;
      if (rubric.length) {
        criteria = rubric.map((item, i) => {
          const given = input.criteria[i];
          return {
            criterion: item.criterion,
            points: item.points,
            score: given?.score ?? null,
            comment: given?.comment ?? '',
          };
        });
        const over = criteria.findIndex((c) => c.score != null && c.score > c.points);
        if (over >= 0) {
          return sendError(
            res,
            400,
            'invalid_input',
            `«${criteria[over].criterion}» admite hasta ${criteria[over].points} puntos.`,
            `criteria.${over}.score`,
          );
        }
        const scored = criteria.filter((c) => c.score != null);
        score = scored.length ? round2(scored.reduce((sum, c) => sum + c.score, 0)) : null;
        if (input.publish && scored.length < criteria.length) {
          const missing = criteria.findIndex((c) => c.score == null);
          return sendError(
            res,
            400,
            'invalid_input',
            `Pon la nota de «${criteria[missing].criterion}» antes de publicar.`,
            `criteria.${missing}.score`,
          );
        }
      }
      if (score != null && score > task.maxPoints) {
        return sendError(
          res,
          400,
          'invalid_input',
          `La nota máxima de esta tarea es ${task.maxPoints}.`,
          'score',
        );
      }
      if (input.publish && score == null) {
        return sendError(res, 400, 'invalid_input', 'Escribe la nota antes de publicar.', 'score');
      }
      const saved = await store.updateEntrega(found.entrega.id, {
        score,
        feedback: input.feedback,
        criteria,
        gradeSource: input.source,
        gradePublished: input.publish,
        status: input.publish ? 'calificada' : 'entregada',
        gradedAt: new Date().toISOString(),
        gradedBy: req.user.id,
      });
      res.json(toPublicEntrega(saved, task, { teacher: true }));
    }),
  );

  app.post(
    '/api/entregas/:id/devolver',
    requireTeacher,
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      const input = validate(returnInput, req.body, res);
      if (!input) return;
      const saved = await store.updateEntrega(found.entrega.id, {
        status: 'devuelta',
        score: null,
        criteria: [],
        feedback: input.feedback,
        gradeSource: 'manual',
        gradePublished: true,
        gradedAt: new Date().toISOString(),
        gradedBy: req.user.id,
      });
      res.json(toPublicEntrega(saved, found.task, { teacher: true }));
    }),
  );

  // --- Comentarios ----------------------------------------------------------------
  const publicComment = ({ id, entregaId, authorName, authorRol, body, createdAt }) => ({
    id,
    entregaId,
    authorName,
    authorRol,
    body,
    createdAt,
  });

  app.get(
    '/api/entregas/:id/comentarios',
    requireUser,
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      const list = await store.listComentarios(found.entrega.id);
      res.json({ comentarios: list.map(publicComment), open: found.entrega.gradePublished });
    }),
  );

  app.post(
    '/api/entregas/:id/comentarios',
    requireUser,
    asyncRoute(async (req, res) => {
      const found = await findEntrega(req, res);
      if (!found) return;
      if (!found.entrega.gradePublished) {
        return sendError(
          res,
          409,
          'not_graded',
          'Los comentarios se abren cuando el docente publica la calificación.',
        );
      }
      const input = validate(commentInput, req.body, res);
      if (!input) return;
      const saved = await store.addComentario({
        entregaId: found.entrega.id,
        authorId: req.user.id,
        authorName:
          req.user.nombre || req.user.email || (isTeacher(req) ? 'Docente' : 'Estudiante'),
        authorRol: isTeacher(req) ? 'docente' : 'estudiante',
        body: input.body,
      });
      res.status(201).json(publicComment(saved));
    }),
  );
}
