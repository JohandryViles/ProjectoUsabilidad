import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

/**
 * Almacén mínimo en un archivo JSON. Suficiente para el prototipo y las pruebas
 * con usuarios; no sustituye una base de datos con cuentas.
 */
export function createFileStore(dir) {
  const file = join(dir, 'db.json');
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

  return createStore(load, persist);
}

export function createMemoryStore() {
  const data = { transcripts: {}, adaptations: {} };
  return createStore(
    async () => data,
    async () => {},
  );
}

// --- Supabase ----------------------------------------------------------------

const TRANSCRIPT_COLUMNS = 'id, title, material_id, status, segments, created_at, updated_at';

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

/** Lanza el error de Supabase si lo hay y devuelve los datos. */
function unwrap({ data, error }) {
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data;
}

/**
 * Almacén en Supabase (tablas transcripts y adaptations de supabase/schema.sql).
 * Usa un cliente con la service_role key: RLS no aplica y el control de acceso
 * lo hace la API. Expone las mismas funciones que createFileStore.
 */
export function createSupabaseStore(supabase) {
  const transcripts = () => supabase.from('transcripts');
  const adaptations = () => supabase.from('adaptations');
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
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createStore(load, persist) {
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
  };
}
