// @vitest-environment node
import Anthropic from '@anthropic-ai/sdk';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { createAiService, MODEL } from '../lib/ai.js';
import { createPictogramService } from '../lib/arasaac.js';
import { createTokenAuth } from '../lib/auth.js';
import { createMemoryStore } from '../lib/store.js';

const TEXT =
  'La fotosíntesis es el proceso por el cual las plantas producen su alimento. Usan la luz del sol, el agua y el dióxido de carbono. Como resultado liberan oxígeno.';

const USERS = {
  'token-docente': { id: 'u-docente', email: 'docente@demo.com', rol: 'docente' },
  'token-estudiante': { id: 'u-estudiante', email: 'visual@demo.com', rol: 'estudiante' },
};

async function serve(deps) {
  const app = createApp({
    ai: createAiService(),
    pictos: createPictogramService({ fetchImpl: async () => ({ ok: false }) }),
    store: createMemoryStore(),
    auth: createTokenAuth(USERS),
    ...deps,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  // Por defecto llama como docente; `token: null` simula una petición sin sesión.
  const call = async (path, { method = 'GET', body, token = 'token-docente' } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const type = res.headers.get('content-type') ?? '';
    return {
      status: res.status,
      type,
      headers: res.headers,
      body: type.includes('json') ? await res.json() : await res.text(),
    };
  };
  return { server, call };
}

describe('API en modo demo', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await serve();
  });
  afterAll(() => ctx.server.close());

  it('reports the AI mode', async () => {
    expect((await ctx.call('/health')).body).toEqual({ ok: true, mode: 'demo' });
  });

  it('returns editable drafts for summary, glossary and plain language', async () => {
    const summary = await ctx.call('/ai/summary', { method: 'POST', body: { text: TEXT } });
    expect(summary.status).toBe(200);
    expect(summary.body.sections.length).toBeGreaterThan(0);
    expect(summary.body).toMatchObject({ source: 'demo', requiresReview: true });

    const glossary = await ctx.call('/ai/glossary', { method: 'POST', body: { text: TEXT } });
    expect(glossary.body.terms.map((t) => t.term)).toContain('fotosíntesis');

    const plain = await ctx.call('/ai/plain-language', { method: 'POST', body: { text: TEXT } });
    expect(plain.body.original).toBe(TEXT);
    expect(plain.body.simplified.length).toBeGreaterThan(0);
  });

  it('explains invalid input in Spanish and names the field', async () => {
    const empty = await ctx.call('/ai/summary', { method: 'POST', body: {} });
    expect(empty.status).toBe(400);
    expect(empty.body.error.field).toBe('text');
    expect(empty.body.error.message).toMatch(/texto/i);

    const big = 'A'.repeat(Math.ceil((5 * 1024 * 1024 * 4) / 3) + 100);
    const tooBig = await ctx.call('/ai/alt-text', {
      method: 'POST',
      body: { imageBase64: big, mediaType: 'image/png' },
    });
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error.message).toMatch(/5 MB/);

    const badType = await ctx.call('/ai/alt-text', {
      method: 'POST',
      body: { imageBase64: 'AAAA', mediaType: 'application/pdf' },
    });
    expect(badType.status).toBe(400);
    expect(badType.body.error).toMatchObject({ field: 'mediaType' });
    expect(badType.body.error.message).toMatch(/PNG, JPG/);
  });

  it('stores, corrects and exports transcripts as VTT and TXT', async () => {
    const created = await ctx.call('/transcripts', {
      method: 'POST',
      body: {
        title: 'Clase de Ciencias',
        segments: [{ start: 0, end: 2, text: 'La fotosintesis', speaker: 'Docente' }],
      },
    });
    expect(created.status).toBe(201);
    const { id } = created.body;

    const updated = await ctx.call(`/transcripts/${id}`, {
      method: 'PUT',
      body: {
        title: 'Clase de Ciencias',
        segments: [{ start: 0, end: 2, text: 'La fotosíntesis', speaker: 'Docente' }],
        status: 'approved',
      },
    });
    expect(updated.body.status).toBe('approved');

    const vtt = await ctx.call(`/transcripts/${id}/vtt`);
    expect(vtt.type).toContain('text/vtt');
    expect(vtt.headers.get('content-disposition')).toContain('clase-de-ciencias.vtt');
    expect(vtt.body).toContain('<v Docente>La fotosíntesis');

    const txt = await ctx.call(`/transcripts/${id}/txt`);
    expect(txt.type).toContain('text/plain');
    expect((await ctx.call('/transcripts/no-existe/vtt')).status).toBe(404);
  });

  it('only publishes approved adaptations to students', async () => {
    const draft = { status: 'draft', summary: { sections: [], keyIdeas: ['borrador'] } };
    await ctx.call('/materials/geometria/adaptations', { method: 'PUT', body: draft });
    const before = await ctx.call('/materials/geometria/adaptations', { token: null });
    expect(before.body).toEqual({ published: null });
    const teacher = await ctx.call('/materials/geometria/adaptations');
    expect(teacher.body.draft.summary.keyIdeas).toEqual(['borrador']);

    await ctx.call('/materials/geometria/adaptations', {
      method: 'PUT',
      body: { ...draft, status: 'approved' },
    });
    await ctx.call('/materials/geometria/adaptations', {
      method: 'PUT',
      body: { status: 'draft', summary: { sections: [], keyIdeas: ['nuevo borrador'] } },
    });
    const student = await ctx.call('/materials/geometria/adaptations', {
      token: 'token-estudiante',
    });
    expect(student.body.draft).toBeUndefined();
    expect(student.body.published.summary.keyIdeas).toEqual(['borrador']);
  });
});

describe('Seguridad por roles', () => {
  let ctx;
  beforeAll(async () => {
    ctx = await serve();
  });
  afterAll(() => ctx.server.close());

  const approve = (token) =>
    ctx.call('/materials/fracciones/adaptations', {
      method: 'PUT',
      token,
      body: { status: 'approved', pictogramText: 'Medio pastel' },
    });

  it('rejects requests without a token with 401', async () => {
    const res = await approve(null);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
    expect(
      (await ctx.call('/ai/summary', { method: 'POST', token: null, body: { text: TEXT } })).status,
    ).toBe(401);
  });

  it('rejects an invalid or expired token with 401', async () => {
    const res = await approve('token-falso');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('invalid_token');
  });

  it('forbids a student from approving adaptations or using the AI (403)', async () => {
    const res = await approve('token-estudiante');
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/docentes/);
    const ai = await ctx.call('/ai/glossary', {
      method: 'POST',
      token: 'token-estudiante',
      body: { text: TEXT },
    });
    expect(ai.status).toBe(403);
    const publicView = await ctx.call('/materials/fracciones/adaptations', { token: null });
    expect(publicView.body.published).toBeNull();
  });

  it('lets a teacher approve adaptations (200)', async () => {
    const res = await approve('token-docente');
    expect(res.status).toBe(200);
    expect(res.body.published.pictogramText).toBe('Medio pastel');
    const student = await ctx.call('/materials/fracciones/adaptations', {
      token: 'token-estudiante',
    });
    expect(student.body).toEqual({ published: res.body.published });
  });

  it('ignores the old ?view=docente parameter for students', async () => {
    const res = await ctx.call('/materials/fracciones/adaptations?view=docente', {
      token: 'token-estudiante',
    });
    expect(res.body.draft).toBeUndefined();
  });
});

describe('Materiales de clase', () => {
  let ctx;
  let base;
  beforeAll(async () => {
    ctx = await serve();
    base = `http://127.0.0.1:${ctx.server.address().port}/api`;
  });
  afterAll(() => ctx.server.close());

  const MATERIAL = {
    title: 'El ciclo del agua',
    subject: 'Ciencias naturales',
    kind: 'Lectura',
    description: 'Cómo el agua pasa de los ríos a las nubes y vuelve.',
    body: TEXT,
  };
  const upload = (id, bytes, type, { token = 'token-docente', name = 'clase 1.pdf' } = {}) =>
    fetch(`${base}/materials/${id}/file`, {
      method: 'PUT',
      headers: {
        'Content-Type': type,
        'X-File-Name': encodeURIComponent(name),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: bytes,
    });

  it('lists the four example materials to anyone, without the full text', async () => {
    const res = await ctx.call('/materials', { token: null });
    expect(res.status).toBe(200);
    const ids = res.body.materials.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['ecosistemas', 'historias', 'geometria']));
    const example = res.body.materials.find((m) => m.id === 'ecosistemas');
    expect(example).toMatchObject({ isExample: true, hasText: true, file: null });
    expect(example.body).toBeUndefined();
    expect((await ctx.call('/materials/ecosistemas', { token: null })).body.body).toContain(
      'ecosistema',
    );
  });

  it('only lets teachers create materials', async () => {
    const anonymous = await ctx.call('/materials', { method: 'POST', token: null, body: MATERIAL });
    expect(anonymous.status).toBe(401);
    const student = await ctx.call('/materials', {
      method: 'POST',
      token: 'token-estudiante',
      body: MATERIAL,
    });
    expect(student.status).toBe(403);
  });

  it('validates the fields and explains each problem in Spanish', async () => {
    const short = await ctx.call('/materials', {
      method: 'POST',
      body: { ...MATERIAL, title: 'A' },
    });
    expect(short.status).toBe(400);
    expect(short.body.error).toMatchObject({ field: 'title' });
    expect(short.body.error.message).toMatch(/título/);

    const script = await ctx.call('/materials', {
      method: 'POST',
      body: { ...MATERIAL, videoUrl: 'javascript:alert(1)' },
    });
    expect(script.status).toBe(400);
    expect(script.body.error.field).toBe('videoUrl');
  });

  it('creates a material that appears first in the library and can be edited', async () => {
    const created = await ctx.call('/materials', { method: 'POST', body: MATERIAL });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ...MATERIAL, isExample: false, file: null });

    const list = await ctx.call('/materials', { token: 'token-estudiante' });
    expect(list.body.materials[0].id).toBe(created.body.id);

    const edited = await ctx.call(`/materials/${created.body.id}`, {
      method: 'PUT',
      body: { ...MATERIAL, title: 'El ciclo del agua, parte 1' },
    });
    expect(edited.body.title).toBe('El ciclo del agua, parte 1');
    expect((await ctx.call('/materials/no-existe')).status).toBe(404);
  });

  it('stores a PDF and serves it inline with its original name', async () => {
    const { body: material } = await ctx.call('/materials', { method: 'POST', body: MATERIAL });
    const pdf = new TextEncoder().encode('%PDF-1.4 prueba');
    expect(
      (await upload(material.id, pdf, 'application/pdf', { token: 'token-estudiante' })).status,
    ).toBe(403);

    const res = await upload(material.id, pdf, 'application/pdf');
    expect(res.status).toBe(200);
    const saved = await res.json();
    expect(saved.file).toMatchObject({ type: 'application/pdf', name: 'clase 1.pdf' });

    const file = await fetch(`http://127.0.0.1:${ctx.server.address().port}${saved.file.url}`);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(file.headers.get('content-disposition')).toContain('inline');
    expect(await file.text()).toBe('%PDF-1.4 prueba');
  });

  it('rejects other formats, files over 4 MB and images without a description', async () => {
    const { body: material } = await ctx.call('/materials', { method: 'POST', body: MATERIAL });
    const doc = await upload(material.id, 'hola', 'application/msword');
    expect(doc.status).toBe(400);
    expect((await doc.json()).error.message).toMatch(/PDF o una imagen/);

    const big = await upload(material.id, new Uint8Array(4 * 1024 * 1024 + 10), 'application/pdf');
    expect(big.status).toBe(413);
    expect((await big.json()).error.message).toMatch(/4 MB/);

    const image = await upload(material.id, new Uint8Array([137, 80, 78, 71]), 'image/png');
    expect(image.status).toBe(400);
    expect((await image.json()).error.field).toBe('fileAlt');

    await ctx.call(`/materials/${material.id}`, {
      method: 'PUT',
      body: { ...MATERIAL, fileAlt: 'Esquema del ciclo del agua con flechas' },
    });
    const described = await upload(material.id, new Uint8Array([137, 80, 78, 71]), 'image/png', {
      name: 'ciclo.png',
    });
    expect(described.status).toBe(200);
    expect((await described.json()).fileAlt).toBe('Esquema del ciclo del agua con flechas');
  });

  it('deletes a material together with its file and adaptations', async () => {
    const { body: material } = await ctx.call('/materials', { method: 'POST', body: MATERIAL });
    await upload(material.id, new TextEncoder().encode('%PDF'), 'application/pdf');
    await ctx.call(`/materials/${material.id}/adaptations`, {
      method: 'PUT',
      body: { status: 'approved', pictogramText: 'El agua sube al cielo' },
    });
    const student = await ctx.call(`/materials/${material.id}`, {
      method: 'DELETE',
      token: 'token-estudiante',
    });
    expect(student.status).toBe(403);
    expect((await ctx.call(`/materials/${material.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await ctx.call(`/materials/${material.id}`)).status).toBe(404);
    expect((await ctx.call(`/materials/${material.id}/file`)).status).toBe(404);
    expect((await ctx.call(`/materials/${material.id}/adaptations`)).body.published).toBeNull();
  });
});

describe('API con Claude', () => {
  function fakeClient(response) {
    return { beta: { messages: { parse: vi.fn(async () => response) } } };
  }

  it('sends the schema and the material as data, and returns the parsed output', async () => {
    const client = fakeClient({
      stop_reason: 'end_turn',
      parsed_output: { sections: [{ heading: 'Idea', points: ['Punto'] }], keyIdeas: ['Idea'] },
    });
    const { server, call } = await serve({ ai: createAiService({ client }) });
    const res = await call('/ai/summary', {
      method: 'POST',
      body: { text: TEXT, title: 'Plantas' },
    });
    server.close();

    expect(res.body).toMatchObject({ source: 'claude', keyIdeas: ['Idea'] });
    const params = client.beta.messages.parse.mock.calls[0][0];
    expect(params.model).toBe(MODEL);
    expect(params.output_config.format.type).toBe('json_schema');
    expect(params.messages[0].content).toContain(`<material>\n${TEXT}\n</material>`);
  });

  it('sends images as base64 content blocks', async () => {
    const client = fakeClient({
      stop_reason: 'end_turn',
      parsed_output: { kind: 'grafico', short: 'Barras', long: 'Largo', dataPoints: [] },
    });
    const { server, call } = await serve({ ai: createAiService({ client }) });
    await call('/ai/alt-text', {
      method: 'POST',
      body: { imageBase64: 'iVBORw0KGgo=', mediaType: 'image/png' },
    });
    server.close();
    const [image] = client.beta.messages.parse.mock.calls[0][0].messages[0].content;
    expect(image).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' },
    });
  });

  it('turns a refusal into a 502 with guidance instead of empty content', async () => {
    const client = fakeClient({ stop_reason: 'refusal', parsed_output: null });
    const { server, call } = await serve({ ai: createAiService({ client }) });
    const res = await call('/ai/glossary', { method: 'POST', body: { text: TEXT } });
    server.close();
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('ai_refusal');
  });

  it('maps SDK rate limits to a 503 in Spanish', async () => {
    const error = new Anthropic.RateLimitError(429, {}, 'rate limited', new Headers());
    const client = { beta: { messages: { parse: vi.fn(async () => Promise.reject(error)) } } };
    const { server, call } = await serve({ ai: createAiService({ client }) });
    const res = await call('/ai/plain-language', { method: 'POST', body: { text: TEXT } });
    server.close();
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/ocupado/);
  });
});

describe('Pictogramas ARASAAC', () => {
  it('looks up content words once, skips stopwords and includes attribution', async () => {
    const fetchImpl = vi.fn(async (url) => {
      const word = decodeURIComponent(url.split('/').at(-1));
      if (word === 'perro') return { ok: true, json: async () => [{ _id: 2517 }] };
      return { ok: false };
    });
    const service = createPictogramService({ fetchImpl });
    const result = await service.forText('El perro y el perro.');
    expect(result.tokens.map((t) => t.word)).toEqual(['El', 'perro', 'y', 'el', 'perro', '.']);
    expect(result.tokens[1].pictogram).toEqual({
      id: 2517,
      url: 'https://static.arasaac.org/pictograms/2517/2517_300.png',
      keyword: 'perro',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.attribution.license).toMatch(/CC BY-NC-SA/);
  });
});
