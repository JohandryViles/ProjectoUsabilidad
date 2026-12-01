import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { SEED_MATERIALS } from './seed-materials.js';

const EXTENSIONS = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const seedMaterials = () => Object.fromEntries(SEED_MATERIALS.map((m) => [m.id, { ...m }]));

/**
 * Forma pública de un material. `file` es null mientras no se suba un archivo; su
 * `url` la decide cada almacén (la API en local, el bucket público en Supabase).
 */
function toPublicMaterial(material, fileUrl) {
  if (!material) return null;
  const { filePath, fileType, fileName } = material;
  return {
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

export function createMemoryStore() {
  const data = { transcripts: {}, adaptations: {}, materials: seedMaterials() };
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
  'id, title, subject, kind, description, body, video_url, file_path, file_type, file_name, file_alt, file_description, is_example, created_by, created_at, updated_at';
export const MATERIALS_BUCKET = 'materiales';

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
  const bucket = () => supabase.storage.from(MATERIALS_BUCKET);
  const fileUrl = (m) => bucket().getPublicUrl(m.filePath).data.publicUrl;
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
  };
}
