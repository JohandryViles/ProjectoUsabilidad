import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'framer-motion';
import App from '../App.jsx';
import { validateMaterialFile, videoEmbedUrl } from '../data/materials.js';
import { validateImage } from '../features/images.js';

const TEXT =
  'La fotosíntesis es el proceso por el cual las plantas producen su alimento. Usan la luz del sol.';

function jsonResponse(body, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

/** Simula el backend: cada ruta devuelve lo indicado; el resto, 404. */
function mockApi(routes) {
  globalThis.fetch = vi.fn((url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${String(url).split('?')[0]}`;
    const handler = routes[key];
    if (!handler) return jsonResponse({ error: { message: 'No encontrado' } }, 404);
    return jsonResponse(...[].concat(handler(init)));
  });
}

function renderTools(hash = '#/herramientas') {
  localStorage.setItem(
    'incluaula.auth_session',
    JSON.stringify({
      user: { id: 'test-teacher', nombre: 'Docente de prueba', rol: 'docente' },
    }),
  );
  window.history.replaceState(null, '', `/${hash}`);
  return render(
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>,
  );
}

const NEW_MATERIAL = {
  id: 'fotosintesis',
  title: 'La fotosíntesis',
  subject: 'Ciencias naturales',
  kind: 'Lectura',
  description: '',
  body: TEXT,
  videoUrl: '',
  fileAlt: '',
  fileDescription: '',
  file: null,
  isExample: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('preparar material (asistente del docente)', () => {
  it('shows the three steps, the two tabs and reports when the server is offline', async () => {
    renderTools();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Preparar material');
    expect(
      screen.getByRole('tab', { name: 'Preparar material' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(screen.getByRole('tab', { name: 'Subtítulos en directo' })).toBeTruthy();
    const steps = within(screen.getByRole('list', { name: 'Pasos' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual([
      '1Material',
      '2Apoyos',
      '3Revisar y publicar',
    ]);
    expect(steps[0].getAttribute('aria-current')).toBe('step');
    expect(await screen.findByText(/El servidor no está disponible/)).toBeTruthy();
  });

  it('offers manual captions in their own tab when the browser has no speech recognition', async () => {
    const user = userEvent.setup();
    renderTools();
    await user.click(screen.getByRole('tab', { name: 'Subtítulos en directo' }));
    const panel = screen.getByRole('tabpanel', { name: 'Subtítulos en directo' });
    expect(within(panel).getByText(/no ofrece reconocimiento de voz/)).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: 'Iniciar captura' })).toBeNull();
    await user.type(within(panel).getByLabelText('Añadir una frase a mano'), 'Hola a todos');
    await user.click(within(panel).getByRole('button', { name: 'Añadir frase' }));
    const log = within(panel).getByRole('log', { name: 'Subtítulos de la clase' });
    expect(log.textContent).toContain('Hola a todos');
    // Los subtítulos no se leen en voz alta por defecto (F3 4.1.3).
    expect(log.getAttribute('aria-live')).toBe('off');
  });

  it('explains each missing field under it and moves focus to the first one', async () => {
    const user = userEvent.setup();
    renderTools();
    await user.click(screen.getByRole('button', { name: 'Publicar material' }));
    const title = screen.getByLabelText('Título');
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Escribe un título de al menos 3 caracteres.')).toBeTruthy();
    expect(screen.getByText('Escribe la asignatura.')).toBeTruthy();
    expect(
      screen.getByText(/Añade un archivo, un enlace de video o audio, o el texto/),
    ).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('rejects files that cannot be shown in the browser, with a text explanation', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderTools();
    const input = screen.getByLabelText('Elegir archivo');
    await user.upload(input, new File(['hola'], 'tarea.docx', { type: 'application/msword' }));
    expect(screen.getByRole('alert').textContent).toMatch(/«tarea.docx» no se puede subir/);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    const big = { name: 'libro.pdf', type: 'application/pdf', size: 4.5 * 1024 * 1024 };
    expect(validateMaterialFile(big)).toMatch(/pesa 4.5 MB y el límite es 4 MB/);
    expect(validateMaterialFile({ name: 'a.pdf', type: 'application/pdf', size: 2048 })).toBe('');
    expect(validateImage({ name: 'g.png', type: 'image/png', size: 6 * 1024 * 1024 })).toMatch(
      /6.0 MB y el límite es 5 MB/,
    );
  });

  it('publishes a new material, then its chosen supports with a single confirmation', async () => {
    const user = userEvent.setup();
    const uploads = [];
    const saved = [];
    mockApi({
      'GET /api/health': () => ({ ok: true, mode: 'demo' }),
      'POST /api/materials': (init) => [{ ...NEW_MATERIAL, ...JSON.parse(init.body) }, 201],
      'PUT /api/materials/fotosintesis/file': (init) => {
        uploads.push({ type: init.headers['Content-Type'], name: init.headers['X-File-Name'] });
        return {
          ...NEW_MATERIAL,
          file: {
            url: '/api/materials/fotosintesis/file',
            type: 'application/pdf',
            name: 'tema.pdf',
          },
        };
      },
      'POST /api/ai/summary': () => ({
        sections: [{ heading: 'Las plantas', points: ['Producen su alimento.'] }],
        keyIdeas: ['Las plantas usan la luz.'],
        source: 'claude',
      }),
      'POST /api/ai/glossary': () => ({
        terms: [
          { term: 'fotosíntesis', definition: 'Cómo comen las plantas.', example: 'Un árbol.' },
        ],
        source: 'claude',
      }),
      'GET /api/materials/fotosintesis/adaptations': () => ({ draft: null, published: null }),
      'PUT /api/materials/fotosintesis/adaptations': (init) => {
        saved.push(JSON.parse(init.body));
        return { ok: true };
      },
    });
    renderTools();

    await user.type(screen.getByLabelText('Título'), 'La fotosíntesis');
    await user.type(screen.getByLabelText('Asignatura'), 'Ciencias naturales');
    await user.upload(
      screen.getByLabelText('Elegir archivo'),
      new File(['%PDF'], 'tema.pdf', { type: 'application/pdf' }),
    );
    await user.type(screen.getByLabelText('Texto de la clase (opcional)'), TEXT);
    await user.click(screen.getByRole('button', { name: 'Publicar material' }));

    expect(
      await screen.findByRole('heading', { name: 'Apoyos para «La fotosíntesis»' }),
    ).toBeTruthy();
    expect(uploads).toEqual([{ type: 'application/pdf', name: 'tema.pdf' }]);
    expect(screen.getByLabelText('Texto base para los apoyos').value).toBe(TEXT);

    await user.click(screen.getByRole('button', { name: 'Generar propuestas' }));
    expect(await screen.findByRole('heading', { name: 'Revisa antes de publicar' })).toBeTruthy();
    const heading = screen.getByLabelText('Encabezado del apartado 1');
    await user.clear(heading);
    await user.type(heading, 'Cómo comen las plantas');

    await user.click(screen.getByRole('button', { name: 'Publicar 2 apoyos' }));
    expect(saved).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Sí, publicar' }));
    expect(
      await screen.findByRole('heading', { name: '«La fotosíntesis» está en la biblioteca' }),
    ).toBeTruthy();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      status: 'approved',
      summary: { sections: [{ heading: 'Cómo comen las plantas' }] },
      glossary: [{ term: 'fotosíntesis' }],
    });
    expect(screen.getByRole('link', { name: 'Ver como estudiante' }).getAttribute('href')).toBe(
      '#/material/fotosintesis/estudiante',
    );
  });

  it('keeps the original text next to the easy-reading version and leaves out what is unchecked', async () => {
    const user = userEvent.setup();
    const saved = [];
    mockApi({
      'GET /api/health': () => ({ ok: true, mode: 'demo' }),
      'GET /api/materials/fotosintesis': () => NEW_MATERIAL,
      'POST /api/ai/plain-language': (init) => ({
        original: JSON.parse(init.body).text,
        simplified: 'Las plantas hacen su comida con luz.',
        changes: ['Frases más cortas.'],
        source: 'demo',
      }),
      'POST /api/ai/summary': () => ({ sections: [], keyIdeas: ['Idea'], source: 'demo' }),
      'GET /api/materials/fotosintesis/adaptations': () => ({ draft: null, published: null }),
      'PUT /api/materials/fotosintesis/adaptations': (init) => {
        saved.push(JSON.parse(init.body));
        return { ok: true };
      },
    });
    renderTools('#/herramientas/fotosintesis');

    expect(
      await screen.findByRole('heading', { name: 'Apoyos para «La fotosíntesis»' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /Glosario/ }));
    await user.click(screen.getByRole('checkbox', { name: /Lectura fácil/ }));
    await user.click(screen.getByRole('button', { name: 'Generar propuestas' }));

    const block = await screen.findByRole('region', { name: 'Lectura fácil' });
    expect(within(block).getByText(/Propuesta de la IA \(modo demo\)/)).toBeTruthy();
    expect(within(block).getByRole('region', { name: 'Texto original' }).textContent).toContain(
      TEXT,
    );
    expect(within(block).getByLabelText('Edita la versión más fácil').value).toBe(
      'Las plantas hacen su comida con luz.',
    );

    const summary = screen.getByRole('region', { name: 'Resumen en lenguaje claro' });
    await user.click(within(summary).getByRole('checkbox', { name: 'Incluir al publicar' }));
    await user.click(screen.getByRole('button', { name: 'Publicar 1 apoyo' }));
    await user.click(screen.getByRole('button', { name: 'Sí, publicar' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].plain).toEqual({
      original: TEXT,
      simplified: 'Las plantas hacen su comida con luz.',
    });
    expect(saved[0].summary).toBeUndefined();
  });

  it('embeds YouTube and Vimeo links and leaves other links as plain links', () => {
    expect(videoEmbedUrl('https://www.youtube.com/watch?v=lAmqsMQG3RM')).toBe(
      'https://www.youtube-nocookie.com/embed/lAmqsMQG3RM',
    );
    expect(videoEmbedUrl('https://youtu.be/lAmqsMQG3RM?t=10')).toBe(
      'https://www.youtube-nocookie.com/embed/lAmqsMQG3RM',
    );
    expect(videoEmbedUrl('https://vimeo.com/76979871')).toBe(
      'https://player.vimeo.com/video/76979871',
    );
    expect(videoEmbedUrl('https://example.com/video.mp4')).toBeNull();
    expect(videoEmbedUrl('javascript:alert(1)')).toBeNull();
  });
});
