import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'framer-motion';
import App from '../App.jsx';
import { exampleMaterials } from '../data/materials.js';

const material = exampleMaterials.find((m) => m.id === 'ecosistemas');
const adaptations = {
  draft: {
    plain: { original: 'Texto original', simplified: 'Versión en borrador sin publicar' },
  },
  published: {
    status: 'approved',
    summary: { keyIdeas: ['Los seres vivos se relacionan con su entorno.'], sections: [] },
    glossary: [
      {
        term: 'ecosistema',
        definition: 'Seres vivos y el lugar donde viven.',
        example: 'Un lago.',
      },
    ],
  },
};

function renderMaterial(rol, hash = '#/material/ecosistemas') {
  localStorage.setItem(
    'incluaula.auth_session',
    JSON.stringify({ user: { id: `test-${rol}`, nombre: 'Cuenta de prueba', rol } }),
  );
  window.history.replaceState(null, '', `/${hash}`);
  globalThis.fetch = vi.fn(async (url) => {
    const path = String(url).split('?')[0];
    const data =
      path === '/api/materials/ecosistemas'
        ? { ...material, file: null }
        : path === '/api/materials/ecosistemas/adaptations'
          ? rol === 'docente'
            ? adaptations
            : { published: adaptations.published }
          : path === '/api/transcripts'
            ? { transcripts: [] }
            : null;
    return new Response(JSON.stringify(data ?? { error: { message: 'No encontrado' } }), {
      status: data ? 200 : 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return render(
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>,
  );
}

describe('página del material', () => {
  it('shows the class text with glossary terms and only the published supports to students', async () => {
    renderMaterial('estudiante');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Un mundo de ecosistemas' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Texto de la clase' }).textContent).toContain(
      'cadena alimentaria',
    );
    expect(await screen.findByText('Los seres vivos se relacionan con su entorno.')).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: 'Ver definición de ecosistema' }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('Versión en borrador sin publicar')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Cómo ver este material' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Preparar apoyos/ })).toBeNull();
  });

  it('lets a teacher see the status of each support and switch to the student view', async () => {
    const user = userEvent.setup();
    renderMaterial('docente');
    const panel = await screen.findByRole('region', { name: 'Apoyos de este material' });
    const items = within(panel).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'ResumenPublicado',
      'GlosarioPublicado',
      'Lectura fácilBorrador sin publicar',
      'PictogramasSin preparar',
      'Descripción de imágenesSin preparar',
    ]);
    expect(
      within(panel)
        .getByRole('link', { name: /Preparar apoyos/ })
        .getAttribute('href'),
    ).toBe('#/herramientas/ecosistemas');

    await user.click(screen.getByRole('button', { name: 'Vista estudiante' }));
    expect(
      screen.getByRole('button', { name: 'Vista estudiante' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.queryByRole('region', { name: 'Apoyos de este material' })).toBeNull();
    expect(screen.getByText(/Así lo ven tus estudiantes/)).toBeTruthy();
    expect(screen.queryByText('Versión en borrador sin publicar')).toBeNull();
  });

  it('opens straight in the student view from the link after publishing', async () => {
    renderMaterial('docente', '#/material/ecosistemas/estudiante');
    await screen.findByRole('heading', { level: 1, name: 'Un mundo de ecosistemas' });
    expect(
      screen.getByRole('button', { name: 'Vista estudiante' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.queryByRole('region', { name: 'Apoyos de este material' })).toBeNull();
  });
});
