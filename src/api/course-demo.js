import { demo } from '../../server/lib/demo.js';
import { buildCourseDemo, DEMO_STUDENT } from '../data/course-demo.js';
import { ApiError } from './client.js';

/**
 * Modo «Datos de ejemplo»: la misma interfaz que `courseApi` (src/api/course.js), pero
 * con los datos de src/data/course-demo.js guardados en este navegador. Sirve para
 * probar las tareas, las entregas y la calificación sin servidor ni cuentas. Aplica
 * las mismas reglas que la API: el estudiante no ve la nota hasta que se publica y
 * los comentarios se abren después.
 */

const KEY = 'incluaula.course-demo.v1';
const files = new Map(); // id de entrega → URL local del archivo adjuntado en esta visita

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.materias && saved?.materials) return saved;
  } catch {
    // Datos dañados: se vuelve a los de ejemplo.
  }
  return buildCourseDemo();
}

function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Sin almacenamiento, los cambios duran lo que dure la visita.
  }
}

export function resetCourseDemo() {
  localStorage.removeItem(KEY);
  files.clear();
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = (value) => JSON.parse(JSON.stringify(value));
const notFound = (what) =>
  new ApiError(`No encontramos ${what}.`, { status: 404, code: 'not_found' });
const round2 = (n) => Math.round(n * 100) / 100;
const isTask = (m) => Boolean(m.acceptsSubmissions);
const average = (values) =>
  values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null;

/** Lo que ve cada rol de una entrega (igual que toPublicEntrega en server/course.js). */
function view(entrega, teacher) {
  if (teacher) return clone(entrega);
  const copy = clone(entrega);
  delete copy.aiDraft;
  return { ...copy, grade: entrega.grade?.published ? copy.grade : null };
}

export function createDemoCourse({ teacher }) {
  let data = load();
  const commit = () => save(data);
  const task = (id) => data.materials.find((m) => m.id === id);
  const entrega = (id) => data.entregas.find((e) => e.id === id);
  const mine = () => data.entregas.filter((e) => e.studentId === DEMO_STUDENT.id);
  const materialsOf = (materiaId) => data.materials.filter((m) => m.materiaId === materiaId);
  const mustGet = (id) => {
    const found = entrega(id);
    if (!found || (!teacher && found.studentId !== DEMO_STUDENT.id)) throw notFound('esa entrega');
    return found;
  };

  return {
    source: 'demo',
    teacher,

    async listMaterias() {
      await wait(150);
      const now = new Date().toISOString();
      return data.materias.map((materia) => {
        const materials = materialsOf(materia.id);
        const tasks = materials.filter(isTask);
        const ids = new Set(tasks.map((t) => t.id));
        const base = { ...materia, materialCount: materials.length, taskCount: tasks.length };
        if (teacher) {
          const list = data.entregas.filter((e) => ids.has(e.materialId));
          return {
            ...base,
            toGrade: list.filter((e) => e.status === 'entregada').length,
            average: average(
              list
                .filter((e) => e.grade?.published && e.grade.score != null)
                .map((e) => (e.grade.score / task(e.materialId).maxPoints) * 10),
            ),
          };
        }
        const pending = tasks.filter((t) => {
          const own = mine().find((e) => e.materialId === t.id);
          return !own || own.status === 'devuelta';
        });
        return {
          ...base,
          pending: pending.length,
          nextDueAt:
            pending
              .map((t) => t.dueAt)
              .filter((d) => d && d >= now)
              .sort()[0] ?? null,
        };
      });
    },
    async getMateria(id) {
      await wait(150);
      const materia = data.materias.find((m) => m.id === id);
      if (!materia) throw notFound('esa materia');
      return { materia: clone(materia), materials: clone(materialsOf(id)) };
    },
    async createMateria(input) {
      const materia = { id: `demo-m-${Date.now()}`, ...input };
      data.materias.push(materia);
      commit();
      return clone(materia);
    },
    async gradebook(id) {
      const { materia, materials } = await this.getMateria(id);
      const tasks = materials.filter(isTask);
      const rows = new Map();
      for (const e of data.entregas) {
        const t = tasks.find((x) => x.id === e.materialId);
        if (!t) continue;
        const row = rows.get(e.studentId) ?? { id: e.studentId, name: e.studentName, cells: {} };
        row.cells[t.id] = {
          entregaId: e.id,
          status: e.status,
          score: e.grade?.score ?? null,
          published: Boolean(e.grade?.published),
          late: e.late,
        };
        rows.set(e.studentId, row);
      }
      return {
        materia,
        tasks: tasks.map(({ id: taskId, title, dueAt, maxPoints }) => ({
          id: taskId,
          title,
          dueAt,
          maxPoints,
        })),
        students: [...rows.values()]
          .map((row) => ({
            ...row,
            average: average(
              tasks
                .filter((t) => row.cells[t.id]?.published && row.cells[t.id].score != null)
                .map((t) => (row.cells[t.id].score / t.maxPoints) * 10),
            ),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es')),
      };
    },

    async getTask(id) {
      await wait(100);
      const found = task(id);
      if (!found) throw notFound('esa tarea');
      return clone(found);
    },
    async listEntregas(materialId) {
      return data.entregas
        .filter((e) => e.materialId === materialId)
        .map((e) => view(e, true))
        .sort((a, b) => a.studentName.localeCompare(b.studentName, 'es'));
    },
    async myEntrega(materialId) {
      await wait(100);
      const found = mine().find((e) => e.materialId === materialId);
      return found ? view(found, false) : null;
    },
    async myEntregas() {
      return mine().map((e) => view(e, false));
    },
    async submit(materialId, { text, file }) {
      await wait(400);
      const t = task(materialId);
      if (!t?.acceptsSubmissions) throw notFound('esa tarea');
      const previous = mine().find((e) => e.materialId === materialId);
      if (previous?.status === 'calificada') {
        throw new ApiError('Esta tarea ya está calificada.', { status: 409 });
      }
      if (!text.trim() && !file && !previous?.file) {
        throw new ApiError('Escribe tu respuesta o adjunta un archivo antes de entregar.', {
          status: 400,
          field: 'text',
        });
      }
      const now = new Date().toISOString();
      const next = {
        id: previous?.id ?? `demo-e-${Date.now()}`,
        materialId,
        studentId: DEMO_STUDENT.id,
        studentName: DEMO_STUDENT.name,
        text: text.trim(),
        file: file ? { url: '', type: file.type, name: file.name } : (previous?.file ?? null),
        status: 'entregada',
        late: Boolean(t.dueAt && now > t.dueAt),
        submittedAt: now,
        updatedAt: now,
        grade: null,
        aiDraft: null,
      };
      if (file) files.set(next.id, URL.createObjectURL(file));
      data.entregas = [...data.entregas.filter((e) => e.id !== next.id), next];
      commit();
      return view(next, false);
    },

    async getEntrega(id) {
      await wait(100);
      const found = mustGet(id);
      return { entrega: view(found, teacher), task: clone(task(found.materialId)) };
    },
    async fileUrl(found) {
      const url = files.get(found.id);
      if (!url) {
        throw new ApiError(
          'En el modo de ejemplo, el archivo solo se puede abrir en la visita en que se adjuntó.',
        );
      }
      return url;
    },
    async suggestGrade(id) {
      const found = mustGet(id);
      const t = task(found.materialId);
      // La IA real tarda unos segundos; aquí se simula una espera corta.
      await wait(900);
      const raw = demo.grade({
        instructions: t.body,
        rubric: t.rubric,
        maxPoints: t.maxPoints,
        text: found.text,
      });
      const aiDraft = {
        ...raw,
        criteria: raw.criteria.map((c, i) => ({ ...c, points: t.rubric[i].points })),
        source: 'demo',
        requiresReview: true,
        createdAt: new Date().toISOString(),
      };
      found.aiDraft = aiDraft;
      commit();
      return clone(aiDraft);
    },
    async saveGrade(id, input) {
      const found = mustGet(id);
      const t = task(found.materialId);
      const criteria = t.rubric.map((item, i) => ({
        criterion: item.criterion,
        points: item.points,
        score: input.criteria[i]?.score ?? null,
        comment: input.criteria[i]?.comment ?? '',
      }));
      const score = t.rubric.length
        ? round2(criteria.reduce((sum, c) => sum + (c.score ?? 0), 0))
        : input.score;
      found.grade = {
        score,
        maxPoints: t.maxPoints,
        feedback: input.feedback,
        criteria,
        source: input.source,
        published: input.publish,
        gradedAt: new Date().toISOString(),
      };
      found.status = input.publish ? 'calificada' : 'entregada';
      found.updatedAt = new Date().toISOString();
      commit();
      return view(found, true);
    },
    async returnEntrega(id, feedback) {
      const found = mustGet(id);
      found.status = 'devuelta';
      found.grade = {
        score: null,
        maxPoints: task(found.materialId).maxPoints,
        feedback,
        criteria: [],
        source: 'manual',
        published: true,
        gradedAt: new Date().toISOString(),
      };
      found.updatedAt = new Date().toISOString();
      commit();
      return view(found, true);
    },

    async listComments(id) {
      const found = mustGet(id);
      return {
        comentarios: clone(data.comentarios.filter((c) => c.entregaId === id)),
        open: Boolean(found.grade?.published),
      };
    },
    async addComment(id, body) {
      const found = mustGet(id);
      if (!found.grade?.published) {
        throw new ApiError('Los comentarios se abren cuando el docente publica la calificación.');
      }
      const comment = {
        id: `demo-c-${Date.now()}`,
        entregaId: id,
        authorName: teacher ? 'Docente (ejemplo)' : DEMO_STUDENT.name,
        authorRol: teacher ? 'docente' : 'estudiante',
        body,
        createdAt: new Date().toISOString(),
      };
      data.comentarios.push(comment);
      commit();
      return clone(comment);
    },

    /** Vuelve a los datos de ejemplo iniciales. */
    reset() {
      resetCourseDemo();
      data = load();
    },
  };
}
