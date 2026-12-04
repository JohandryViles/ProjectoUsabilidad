import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { SEED_MATERIALS, SEED_MATERIAS } from './seed-materials.js';

const EXTENSIONS = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const seedMaterials = () => Object.fromEntries(SEED_MATERIALS.map((m) => [m.id, { ...m }]));
const seedMaterias = () => Object.fromEntries(SEED_MATERIAS.map((m) => [m.id, { ...m }]));

/** Versión de los datos de ejemplo del almacén local (2: materias y tareas). */
const SEED_VERSION = 2;

/** Campos de tarea de los materiales guardados antes de que existieran las tareas. */
export const TASK_DEFAULTS = {
  materiaId: null,
  dueAt: null,
  maxPoints: 10,
  rubric: [],
  acceptsSubmissions: false,
  gradingMode: 'manual',
};

/** Una entrega recién hecha: sin nota, sin borrador de IA. */
const UNGRADED = {
  status: 'entregada',
  score: null,
  feedback: '',
  criteria: [],
  gradeSource: null,
  gradePublished: false,
  gradedAt: null,
  gradedBy: null,
  aiDraft: null,
};

/**
 * Forma pública de un material. `file` es null mientras no se suba un archivo; su
 * `url` la decide cada almacén (la API en local, el bucket público en Supabase).
 */
function toPublicMaterial(material, fileUrl) {
  if (!material) return null;
  const { filePath, fileType, fileName } = material;
  return {
    ...TASK_DEFAULTS,
    ...omit(material, PRIVATE_MATERIAL_KEYS),
    file: filePath ? { url: fileUrl(material), type: fileType, name: fileName } : null,
  };
}

/** Campos internos que no salen por la API (la ruta del archivo y quién lo creó). */
export const PRIVATE_MATERIAL_KEYS = ['filePath', 'fileType', 'fileName', 'createdBy'];

export const omit = (object, keys) =>
  Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

/** En el listado no viaja el texto completo; basta con saber si lo hay. */
function toListItem({ body, ...material }) {
  return { ...material, hasText: Boolean(body?.trim()) };
}

const newestFirst = (a, b) => b.createdAt.localeCompare(a.createdAt);

/**
 * Almacén mínimo en un archivo JSON. Suficiente para el prototipo y las pruebas
 * con usuarios; no sustituye una base de datos con cuentas.
 */
export function createFileStore(dir) {
  const file = join(dir, 'db.json');
  const uploads = join(dir, 'uploads');
  let data = null;
  let queue = Promise.resolve();

  async function load() {
    if (data) return data;
    try {
      data = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      data = {};
    }
    data.transcripts ??= {};
    data.adaptations ??= {};
    data.materials ??= seedMaterials();
    data.entregas ??= {};
    data.comentarios ??= {};
    if ((data.seedVersion ?? 1) < SEED_VERSION) upgradeSeeds(data);
    return data;
  }

  function persist() {
    queue = queue.then(async () => {
      await mkdir(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(data, null, 2));
      await rename(tmp, file);
    });
    return queue;
  }

  const files = {
    async write(name, buffer) {
      await mkdir(uploads, { recursive: true });
      await writeFile(join(uploads, name), buffer);
    },
    async read(name) {
      return readFile(join(uploads, name)).catch(() => null);
    },
    async remove(name) {
      await rm(join(uploads, name), { force: true });
    },
  };

  return createStore(load, persist, files);
}

/**
 * Lleva un db.json anterior a las tareas a la versión actual: añade las materias y
 * las tareas de ejemplo, y los campos de tarea a los ejemplos que no se editaron.
 */
function upgradeSeeds(data) {
  data.materias = { ...seedMaterias(), ...data.materias };
  for (const seed of SEED_MATERIALS) {
    const current = data.materials[seed.id];
    if (!current) data.materials[seed.id] = { ...seed };
    else if (current.updatedAt === seed.updatedAt) data.materials[seed.id] = { ...seed };
  }
  data.seedVersion = SEED_VERSION;
}

export function createMemoryStore() {
  const data = {
    transcripts: {},
    adaptations: {},
    materials: seedMaterials(),
    materias: seedMaterias(),
    entregas: {},
    comentarios: {},
    seedVersion: SEED_VERSION,
  };
  const blobs = new Map();
  return createStore(
    async () => data,
    async () => {},
    {
      write: async (name, buffer) => void blobs.set(name, buffer),
      read: async (name) => blobs.get(name) ?? null,
      remove: async (name) => void blobs.delete(name),
    },
  );
}

// --- Supabase ----------------------------------------------------------------

const TRANSCRIPT_COLUMNS = 'id, title, material_id, status, segments, created_at, updated_at';
const MATERIAL_COLUMNS =
  'id, title, subject, kind, description, body, video_url, file_path, file_type, file_name, file_alt, file_description, is_example, created_by, created_at, updated_at, materia_id, due_at, max_points, rubric, accepts_submissions, grading_mode';
const MATERIA_COLUMNS = 'id, name, description, color, created_by, created_at';
const ENTREGA_COLUMNS =
  'id, material_id, student_id, student_name, body, file_path, file_type, file_name, status, submitted_at, score, feedback, criteria, grade_source, grade_published, graded_at, graded_by, ai_draft, created_at, updated_at';
const COMENTARIO_COLUMNS = 'id, entrega_id, author_id, author_name, author_rol, body, created_at';
export const MATERIALS_BUCKET = 'materiales';
export const ENTREGAS_BUCKET = 'entregas';

function fromTranscriptRow(row) {
  if (!row) return null;
  const { material_id, created_at, updated_at, title, ...rest } = row;
  return {
    ...rest,
    ...(title != null ? { title } : {}),
    ...(material_id != null ? { materialId: material_id } : {}),
    createdAt: created_at,
    updatedAt: updated_at,
  };
}

function toTranscriptRow({ title, materialId, segments, status }) {
  return {
    ...(title !== undefined ? { title } : {}),
    ...(materialId !== undefined ? { material_id: materialId } : {}),
    ...(segments !== undefined ? { segments } : {}),
    ...(status !== undefined ? { status } : {}),
  };
}

function fromAdaptationRow(row) {
  if (!row) return null;
  return {
    materialId: row.material_id,
    draft: row.draft,
    published: row.published,
    updatedAt: row.updated_at,
  };
}

function fromMaterialRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    kind: row.kind,
    description: row.description ?? '',
    body: row.body ?? '',
    videoUrl: row.video_url ?? '',
    fileAlt: row.file_alt ?? '',
    fileDescription: row.file_description ?? '',
    filePath: row.file_path,
    fileType: row.file_type,
    fileName: row.file_name,
    isExample: row.is_example,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    materiaId: row.materia_id ?? null,
    dueAt: row.due_at ?? null,
    maxPoints: Number(row.max_points ?? 10),
    rubric: row.rubric ?? [],
    acceptsSubmissions: Boolean(row.accepts_submissions),
    gradingMode: row.grading_mode ?? 'manual',
  };
}

function fromMateriaRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    color: row.color,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function fromEntregaRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    materialId: row.material_id,
    studentId: row.student_id,
    studentName: row.student_name ?? '',
    text: row.body ?? '',
    filePath: row.file_path,
    fileType: row.file_type,
    fileName: row.file_name,
    status: row.status,
    submittedAt: row.submitted_at,
    score: row.score == null ? null : Number(row.score),
    feedback: row.feedback ?? '',
    criteria: row.criteria ?? [],
    gradeSource: row.grade_source,
    gradePublished: Boolean(row.grade_published),
    gradedAt: row.graded_at,
    gradedBy: row.graded_by,
    aiDraft: row.ai_draft ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ENTREGA_PATCH_COLUMNS = {
  status: 'status',
  score: 'score',
  feedback: 'feedback',
  criteria: 'criteria',
  gradeSource: 'grade_source',
  gradePublished: 'grade_published',
  gradedAt: 'graded_at',
  gradedBy: 'graded_by',
  aiDraft: 'ai_draft',
};

function toEntregaPatch(patch) {
  return Object.fromEntries(
    Object.entries(patch)
      .filter(([key]) => key in ENTREGA_PATCH_COLUMNS)
      .map(([key, value]) => [ENTREGA_PATCH_COLUMNS[key], value]),
  );
}

function fromComentarioRow(row) {
  return {
    id: row.id,
    entregaId: row.entrega_id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorRol: row.author_rol,
    body: row.body,
    createdAt: row.created_at,
  };
}

function toMaterialRow(input) {
  return {
    title: input.title,
    subject: input.subject,
    kind: input.kind,
    description: input.description,
    body: input.body,
    video_url: input.videoUrl,
    file_alt: input.fileAlt,
    file_description: input.fileDescription,
    materia_id: input.materiaId ?? null,
    due_at: input.dueAt ?? null,
    max_points: input.maxPoints ?? 10,
    rubric: input.rubric ?? [],
    accepts_submissions: Boolean(input.acceptsSubmissions),
    grading_mode: input.gradingMode ?? 'manual',
  };
}

/** Lanza el error de Supabase si lo hay y devuelve los datos. */
function unwrap({ data, error }) {
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data;
}

/**
 * Almacén en Supabase (tablas transcripts, adaptations y materials, y el bucket
 * «materiales» de supabase/schema.sql). Usa un cliente con la service_role key: RLS
 * no aplica y el control de acceso lo hace la API. Expone las mismas funciones que
 * createFileStore.
 */
export function createSupabaseStore(supabase) {
  const transcripts = () => supabase.from('transcripts');
  const adaptations = () => supabase.from('adaptations');
  const materials = () => supabase.from('materials');
  const materias = () => supabase.from('materias');
  const entregas = () => supabase.from('entregas');
  const comentarios = () => supabase.from('comentarios');
  const bucket = () => supabase.storage.from(MATERIALS_BUCKET);
  const entregasBucket = () => supabase.storage.from(ENTREGAS_BUCKET);
  const fileUrl = (m) => bucket().getPublicUrl(m.filePath).data.publicUrl;
  const findEntregaRow = async (id) =>
    UUID.test(id)
      ? fromEntregaRow(unwrap(await entregas().select(ENTREGA_COLUMNS).eq('id', id).maybeSingle()))
      : null;
  const findMaterialRow = async (id) =>
    fromMaterialRow(unwrap(await materials().select(MATERIAL_COLUMNS).eq('id', id).maybeSingle()));

  return {
    async createTranscript(input) {
      const row = unwrap(
        await transcripts()
          .insert({ status: 'draft', ...toTranscriptRow(input) })
          .select(TRANSCRIPT_COLUMNS)
          .single(),
      );
      return fromTranscriptRow(row);
    },
    async getTranscript(id) {
      if (!UUID.test(id)) return null;
      const row = unwrap(await transcripts().select(TRANSCRIPT_COLUMNS).eq('id', id).maybeSingle());
      return fromTranscriptRow(row);
    },
    async listTranscripts() {
      const rows = unwrap(
        await transcripts()
          .select(TRANSCRIPT_COLUMNS)
          .order('updated_at', { ascending: false })
          .limit(200),
      );
      return rows.map((row) => {
        const { id, title, materialId, status, updatedAt, segments } = fromTranscriptRow(row);
        return { id, title, materialId, status, updatedAt, segmentCount: segments.length };
      });
    },
    async updateTranscript(id, input) {
      if (!UUID.test(id)) return null;
      const row = unwrap(
        await transcripts()
          .update(toTranscriptRow(input))
          .eq('id', id)
          .select(TRANSCRIPT_COLUMNS)
          .maybeSingle(),
      );
      return fromTranscriptRow(row);
    },
    async getAdaptations(materialId) {
      const row = unwrap(
        await adaptations().select('*').eq('material_id', materialId).maybeSingle(),
      );
      return fromAdaptationRow(row);
    },
    async saveAdaptations(materialId, { draft = null, published = null }) {
      const row = unwrap(
        await adaptations()
          .upsert({ material_id: materialId, draft, published }, { onConflict: 'material_id' })
          .select('*')
          .single(),
      );
      return fromAdaptationRow(row);
    },

    async listMaterials() {
      const rows = unwrap(
        await materials().select(MATERIAL_COLUMNS).order('created_at', { ascending: false }),
      );
      return rows.map((row) => toListItem(toPublicMaterial(fromMaterialRow(row), fileUrl)));
    },
    async getMaterial(id) {
      return toPublicMaterial(await findMaterialRow(id), fileUrl);
    },
    async createMaterial(input, { createdBy } = {}) {
      const row = unwrap(
        await materials()
          .insert({
            ...toMaterialRow(input),
            created_by: UUID.test(createdBy ?? '') ? createdBy : null,
          })
          .select(MATERIAL_COLUMNS)
          .single(),
      );
      return toPublicMaterial(fromMaterialRow(row), fileUrl);
    },
    async updateMaterial(id, input) {
      const row = unwrap(
        await materials()
          .update(toMaterialRow(input))
          .eq('id', id)
          .select(MATERIAL_COLUMNS)
          .maybeSingle(),
      );
      return toPublicMaterial(fromMaterialRow(row), fileUrl);
    },
    async deleteMaterial(id) {
      const current = await findMaterialRow(id);
      if (!current) return false;
      if (current.filePath) await bucket().remove([current.filePath]);
      const files = unwrap(
        await entregas().select('file_path').eq('material_id', id).not('file_path', 'is', null),
      );
      if (files.length) await entregasBucket().remove(files.map((f) => f.file_path));
      // Las entregas y sus comentarios se borran en cascada.
      unwrap(await materials().delete().eq('id', id));
      unwrap(await adaptations().delete().eq('material_id', id));
      return true;
    },
    async saveMaterialFile(id, { buffer, type, name }) {
      const current = await findMaterialRow(id);
      if (!current) return null;
      const path = `${id}/${randomUUID()}.${EXTENSIONS[type]}`;
      unwrap(await bucket().upload(path, buffer, { contentType: type, upsert: false }));
      const row = unwrap(
        await materials()
          .update({ file_path: path, file_type: type, file_name: name })
          .eq('id', id)
          .select(MATERIAL_COLUMNS)
          .single(),
      );
      if (current.filePath) await bucket().remove([current.filePath]);
      return toPublicMaterial(fromMaterialRow(row), fileUrl);
    },
    async readMaterialFile(id) {
      const current = await findMaterialRow(id);
      if (!current?.filePath) return null;
      const blob = unwrap(await bucket().download(current.filePath));
      return {
        buffer: Buffer.from(await blob.arrayBuffer()),
        type: current.fileType,
        name: current.fileName,
      };
    },

    async listMaterias() {
      const rows = unwrap(await materias().select(MATERIA_COLUMNS).order('name'));
      return rows.map(fromMateriaRow);
    },
    async createMateria(input, { createdBy } = {}) {
      const row = unwrap(
        await materias()
          .insert({ ...input, created_by: UUID.test(createdBy ?? '') ? createdBy : null })
          .select(MATERIA_COLUMNS)
          .single(),
      );
      return fromMateriaRow(row);
    },

    async listEntregas({ materialId, studentId } = {}) {
      let query = entregas().select(ENTREGA_COLUMNS);
      if (materialId) query = query.eq('material_id', materialId);
      if (studentId) {
        if (!UUID.test(studentId)) return [];
        query = query.eq('student_id', studentId);
      }
      const rows = unwrap(await query.order('submitted_at', { ascending: false }).limit(2000));
      return rows.map(fromEntregaRow);
    },
    getEntrega: findEntregaRow,
    async submitEntrega({ materialId, studentId, studentName, text }) {
      const row = unwrap(
        await entregas()
          .upsert(
            {
              material_id: materialId,
              student_id: studentId,
              student_name: studentName,
              body: text,
              submitted_at: new Date().toISOString(),
              ...toEntregaPatch(UNGRADED),
            },
            { onConflict: 'material_id,student_id' },
          )
          .select(ENTREGA_COLUMNS)
          .single(),
      );
      return fromEntregaRow(row);
    },
    async updateEntrega(id, patch) {
      if (!UUID.test(id)) return null;
      const row = unwrap(
        await entregas()
          .update(toEntregaPatch(patch))
          .eq('id', id)
          .select(ENTREGA_COLUMNS)
          .maybeSingle(),
      );
      return fromEntregaRow(row);
    },
    async saveEntregaFile(id, { buffer, type, name }) {
      const current = await findEntregaRow(id);
      if (!current) return null;
      const path = `${current.materialId}/${id}/${randomUUID()}.${EXTENSIONS[type]}`;
      unwrap(await entregasBucket().upload(path, buffer, { contentType: type, upsert: false }));
      const row = unwrap(
        await entregas()
          .update({ file_path: path, file_type: type, file_name: name })
          .eq('id', id)
          .select(ENTREGA_COLUMNS)
          .single(),
      );
      if (current.filePath) await entregasBucket().remove([current.filePath]);
      return fromEntregaRow(row);
    },
    async readEntregaFile(id) {
      const current = await findEntregaRow(id);
      if (!current?.filePath) return null;
      const blob = unwrap(await entregasBucket().download(current.filePath));
      return {
        buffer: Buffer.from(await blob.arrayBuffer()),
        type: current.fileType,
        name: current.fileName,
      };
    },

    async listComentarios(entregaId) {
      if (!UUID.test(entregaId)) return [];
      const rows = unwrap(
        await comentarios()
          .select(COMENTARIO_COLUMNS)
          .eq('entrega_id', entregaId)
          .order('created_at'),
      );
      return rows.map(fromComentarioRow);
    },
    async addComentario({ entregaId, authorId, authorName, authorRol, body }) {
      const row = unwrap(
        await comentarios()
          .insert({
            entrega_id: entregaId,
            author_id: UUID.test(authorId ?? '') ? authorId : null,
            author_name: authorName,
            author_rol: authorRol,
            body,
          })
          .select(COMENTARIO_COLUMNS)
          .single(),
      );
      return fromComentarioRow(row);
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** En local el archivo lo sirve la API; `v` cambia al reemplazarlo y evita la caché. */
const localFileUrl = (m) =>
  `/api/materials/${encodeURIComponent(m.id)}/file?v=${encodeURIComponent(m.filePath)}`;

function createStore(load, persist, files) {
  return {
    async createTranscript(input) {
      const db = await load();
      const now = new Date().toISOString();
      const id = randomUUID();
      db.transcripts[id] = { id, status: 'draft', ...input, createdAt: now, updatedAt: now };
      await persist();
      return db.transcripts[id];
    },
    async getTranscript(id) {
      return (await load()).transcripts[id] ?? null;
    },
    async listTranscripts() {
      return Object.values((await load()).transcripts)
        .map(({ id, title, materialId, status, updatedAt, segments }) => ({
          id,
          title,
          materialId,
          status,
          updatedAt,
          segmentCount: segments.length,
        }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async updateTranscript(id, input) {
      const db = await load();
      if (!db.transcripts[id]) return null;
      db.transcripts[id] = { ...db.transcripts[id], ...input, updatedAt: new Date().toISOString() };
      await persist();
      return db.transcripts[id];
    },
    async getAdaptations(materialId) {
      return (await load()).adaptations[materialId] ?? null;
    },
    async saveAdaptations(materialId, input) {
      const db = await load();
      db.adaptations[materialId] = { materialId, ...input, updatedAt: new Date().toISOString() };
      await persist();
      return db.adaptations[materialId];
    },

    async listMaterials() {
      return Object.values((await load()).materials)
        .sort(newestFirst)
        .map((m) => toListItem(toPublicMaterial(m, localFileUrl)));
    },
    async getMaterial(id) {
      return toPublicMaterial((await load()).materials[id], localFileUrl);
    },
    async createMaterial(input, { createdBy } = {}) {
      const db = await load();
      const now = new Date().toISOString();
      const id = randomUUID();
      db.materials[id] = {
        id,
        ...input,
        filePath: null,
        fileType: null,
        fileName: null,
        isExample: false,
        createdBy: createdBy ?? null,
        createdAt: now,
        updatedAt: now,
      };
      await persist();
      return toPublicMaterial(db.materials[id], localFileUrl);
    },
    async updateMaterial(id, input) {
      const db = await load();
      if (!db.materials[id]) return null;
      db.materials[id] = { ...db.materials[id], ...input, updatedAt: new Date().toISOString() };
      await persist();
      return toPublicMaterial(db.materials[id], localFileUrl);
    },
    async deleteMaterial(id) {
      const db = await load();
      const current = db.materials[id];
      if (!current) return false;
      if (current.filePath) await files.remove(current.filePath);
      for (const entrega of Object.values(db.entregas)) {
        if (entrega.materialId !== id) continue;
        if (entrega.filePath) await files.remove(entrega.filePath);
        removeComentarios(db, entrega.id);
        delete db.entregas[entrega.id];
      }
      delete db.materials[id];
      delete db.adaptations[id];
      await persist();
      return true;
    },
    async saveMaterialFile(id, { buffer, type, name }) {
      const db = await load();
      const current = db.materials[id];
      if (!current) return null;
      const path = `${id}-${randomUUID()}.${EXTENSIONS[type]}`;
      await files.write(path, buffer);
      if (current.filePath) await files.remove(current.filePath);
      db.materials[id] = {
        ...current,
        filePath: path,
        fileType: type,
        fileName: name,
        updatedAt: new Date().toISOString(),
      };
      await persist();
      return toPublicMaterial(db.materials[id], localFileUrl);
    },
    async readMaterialFile(id) {
      const current = (await load()).materials[id];
      if (!current?.filePath) return null;
      const buffer = await files.read(current.filePath);
      return buffer && { buffer, type: current.fileType, name: current.fileName };
    },

    async listMaterias() {
      return Object.values((await load()).materias ?? {}).sort((a, b) =>
        a.name.localeCompare(b.name, 'es'),
      );
    },
    async createMateria(input, { createdBy } = {}) {
      const db = await load();
      db.materias ??= {};
      const id = randomUUID();
      db.materias[id] = {
        id,
        ...input,
        createdBy: createdBy ?? null,
        createdAt: new Date().toISOString(),
      };
      await persist();
      return db.materias[id];
    },

    async listEntregas({ materialId, studentId } = {}) {
      return Object.values((await load()).entregas)
        .filter(
          (e) =>
            (!materialId || e.materialId === materialId) &&
            (!studentId || e.studentId === studentId),
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    },
    async getEntrega(id) {
      return (await load()).entregas[id] ?? null;
    },
    async submitEntrega({ materialId, studentId, studentName, text }) {
      const db = await load();
      const now = new Date().toISOString();
      const previous = Object.values(db.entregas).find(
        (e) => e.materialId === materialId && e.studentId === studentId,
      );
      const id = previous?.id ?? randomUUID();
      db.entregas[id] = {
        filePath: null,
        fileType: null,
        fileName: null,
        createdAt: now,
        ...previous,
        ...UNGRADED,
        id,
        materialId,
        studentId,
        studentName,
        text,
        submittedAt: now,
        updatedAt: now,
      };
      await persist();
      return db.entregas[id];
    },
    async updateEntrega(id, patch) {
      const db = await load();
      if (!db.entregas[id]) return null;
      const allowed = Object.fromEntries(
        Object.entries(patch).filter(([key]) => key in UNGRADED || key === 'status'),
      );
      db.entregas[id] = { ...db.entregas[id], ...allowed, updatedAt: new Date().toISOString() };
      await persist();
      return db.entregas[id];
    },
    async saveEntregaFile(id, { buffer, type, name }) {
      const db = await load();
      const current = db.entregas[id];
      if (!current) return null;
      const path = `entrega-${id}-${randomUUID()}.${EXTENSIONS[type]}`;
      await files.write(path, buffer);
      if (current.filePath) await files.remove(current.filePath);
      db.entregas[id] = {
        ...current,
        filePath: path,
        fileType: type,
        fileName: name,
        updatedAt: new Date().toISOString(),
      };
      await persist();
      return db.entregas[id];
    },
    async readEntregaFile(id) {
      const current = (await load()).entregas[id];
      if (!current?.filePath) return null;
      const buffer = await files.read(current.filePath);
      return buffer && { buffer, type: current.fileType, name: current.fileName };
    },

    async listComentarios(entregaId) {
      return Object.values((await load()).comentarios)
        .filter((c) => c.entregaId === entregaId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async addComentario(input) {
      const db = await load();
      const id = randomUUID();
      db.comentarios[id] = { id, ...input, createdAt: new Date().toISOString() };
      await persist();
      return db.comentarios[id];
    },
  };
}

function removeComentarios(db, entregaId) {
  for (const [id, comentario] of Object.entries(db.comentarios)) {
    if (comentario.entregaId === entregaId) delete db.comentarios[id];
  }
}
