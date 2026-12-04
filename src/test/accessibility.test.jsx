import { describe, expect, it, vi } from 'vitest';
import axe from 'axe-core';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'framer-motion';
import App from '../App.jsx';

function renderApp(hash = '#/inicio', role = 'estudiante') {
  localStorage.setItem(
    'incluaula.auth_session',
    JSON.stringify({ user: { id: `test-${role}`, nombre: 'Cuenta de prueba', rol: role } }),
  );
  window.history.replaceState(null, '', `/${hash}`);
  return render(
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>,
  );
}

async function expectNoAxeViolations() {
  // jsdom no tiene canvas real; color-contrast se valida por separado desde los tokens CSS.
  const canvas = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(function () {
      return {
        canvas: this,
        measureText: (text) => ({ width: text.length * 10 }),
        fillText: () => {},
        clearRect: () => {},
        getImageData: (_x, _y, width, height) => ({
          data: new Uint8ClampedArray(Math.ceil(width * height * 4)).fill(255),
        }),
      };
    });
  let results;
  try {
    results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
    });
  } finally {
    canvas.mockRestore();
  }
  const summary = results.violations
    .map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(', ')).join('; ')}`,
    )
    .join('\n');
  expect(results.violations, summary).toEqual([]);
}

describe('axe accessibility audit', () => {
  it('checks the home and library views', async () => {
    renderApp();
    await expectNoAxeViolations();
    await userEvent.setup().click(
      within(screen.getByRole('navigation', { name: 'Navegación principal' })).getByRole('link', {
        name: 'Biblioteca',
      }),
    );
    await waitFor(() => expect(window.location.hash).toBe('#/biblioteca'));
    await expectNoAxeViolations();
  });

  it('checks the student classroom view', async () => {
    renderApp('#/clase');
    await screen.findAllByRole('alert');
    await expectNoAxeViolations();
  });

  it('checks published glossary disclosures and their keyboard accessible content', async () => {
    const responses = {
      'GET /api/health': { ok: true, mode: 'demo' },
      'GET /api/transcripts': { transcripts: [] },
      'GET /api/materials/ecosistemas/adaptations': {
        published: {
          status: 'approved',
          summary: {
            keyIdeas: ['Ecosistema conecta a los seres vivos con su entorno.'],
            sections: [
              { heading: 'Resumen', points: ['El ecosistema incluye la vida y su entorno.'] },
            ],
          },
          glossary: [
            {
              term: 'Ecosistema',
              definition: 'Los seres vivos y su entorno.',
              example: 'Un bosque.',
            },
          ],
        },
      },
    };
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const key = `${init.method ?? 'GET'} ${String(url).split('?')[0]}`;
      const data = responses[key];
      return new Response(JSON.stringify(data ?? { error: { message: 'No encontrado' } }), {
        status: data ? 200 : 404,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const user = userEvent.setup();
    renderApp('#/clase');
    const [inlineTerm] = await screen.findAllByRole('button', {
      name: 'Ver definición de Ecosistema',
    });
    await user.click(inlineTerm);
    expect(screen.getByRole('dialog', { name: 'Definición de Ecosistema' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Definición de Ecosistema' })).toBeNull();
    expect(document.activeElement).toBe(inlineTerm);

    const term = screen.getByText('Ecosistema', { selector: 'summary' });
    await user.click(term);
    expect(screen.getByText('Los seres vivos y su entorno.')).toBeTruthy();
    expect(screen.getByText('Ejemplo: Un bosque.')).toBeTruthy();
    await expectNoAxeViolations();
  });

  it('checks the material page in teacher and student views', async () => {
    const user = userEvent.setup();
    renderApp('#/material/ecosistemas', 'docente');
    await screen.findByRole('heading', { level: 1, name: 'Un mundo de ecosistemas' });
    await screen.findAllByRole('alert');
    await expectNoAxeViolations();
    await user.click(screen.getByRole('button', { name: 'Vista estudiante' }));
    await expectNoAxeViolations();
  });

  it('checks the teacher tools and accessibility preferences dialog', async () => {
    const user = userEvent.setup();
    renderApp('#/herramientas', 'docente');
    await screen.findByText(/El servidor no está disponible/);
    await expectNoAxeViolations();
    await user.click(screen.getByRole('button', { name: /Accesibilidad/ }));
    await screen.findByRole('dialog', { name: 'Preferencias de accesibilidad' });
    await expectNoAxeViolations();
  });

  it('checks the subject, task, submissions, grading and gradebook pages', async () => {
    localStorage.removeItem('incluaula.course-demo.v1');
    localStorage.setItem('incluaula.course-demo-on.v1', 'true');
    const pages = [
      ['#/materias', 'estudiante', () => screen.findByRole('list', { name: 'Materias' })],
      ['#/pendientes', 'estudiante', () => screen.findByRole('heading', { name: /^Esta semana/ })],
      ['#/materia/ciencias-naturales', 'estudiante', () => screen.findByRole('tablist')],
      ['#/tarea/demo-cadena', 'estudiante', () => screen.findByText('Enviar comentario')],
      ['#/tarea/geometria', 'estudiante', () => screen.findByLabelText('Tu respuesta')],
      ['#/materia/matematicas', 'docente', () => screen.findByRole('table')],
      ['#/tarea/geometria/entregas', 'docente', () => screen.findByRole('table')],
      [
        '#/calificar/demo-e-final',
        'docente',
        () => screen.findByLabelText('Comentario para el estudiante'),
      ],
      ['#/materia/ciencias-naturales/calificaciones', 'docente', () => screen.findByRole('table')],
    ];
    for (const [hash, role, ready] of pages) {
      const view = renderApp(hash, role);
      await ready();
      await expectNoAxeViolations();
      view.unmount();
    }
    localStorage.removeItem('incluaula.course-demo-on.v1');
  }, 20000);

  it('checks the home page and the sign-in and sign-up forms without a session', async () => {
    for (const [hash, ready] of [
      [
        '#/inicio',
        () =>
          screen.findByRole('heading', {
            level: 1,
            name: 'Clases que se adaptan a cada estudiante',
          }),
      ],
      ['#/ingresar', () => screen.findByRole('heading', { level: 1, name: 'Iniciar sesión' })],
      ['#/registro', () => screen.findByRole('heading', { level: 1, name: 'Crear una cuenta' })],
    ]) {
      localStorage.clear();
      window.history.replaceState(null, '', `/${hash}`);
      const view = render(
        <LazyMotion features={domAnimation} strict>
          <App />
        </LazyMotion>,
      );
      await ready();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      await expectNoAxeViolations();
      view.unmount();
    }
  });
});
