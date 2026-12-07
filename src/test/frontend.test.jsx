import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'framer-motion';
import App from '../App.jsx';
import { initialPrefs, DEFAULTS } from '../preferences.js';
import { pageFromHash, routeFromHash } from '../hooks/useNavigation.js';
import { exampleMaterials, isAudioUrl, materialFormat } from '../data/materials.js';

function renderApp() {
  return render(
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>,
  );
}

function signInAsStudent() {
  localStorage.setItem(
    'incluaula.auth_session',
    JSON.stringify({
      user: { id: 'test-student', nombre: 'Estudiante de prueba', rol: 'estudiante' },
    }),
  );
}

describe('frontend accessibility regressions', () => {
  it('keeps the visible brand in its accessible name and hides decorative SVGs', () => {
    signInAsStudent();
    const { container } = renderApp();
    // La marca del menú lateral y la de la barra superior (móvil o sin sesión).
    for (const brand of screen.getAllByRole('link', { name: 'IncluAula IA, inicio' })) {
      expect(brand.textContent.replace(/\s+/g, ' ').trim()).toBe('IncluAula IA');
    }
    // El avatar es decorativo: no debe anunciarse como imagen sin información.
    expect(screen.queryByRole('img', { name: 'Espacio de estudiante' })).toBeNull();
    const icons = [...container.querySelectorAll('svg')];
    expect(icons.length).toBeGreaterThan(10);
    expect(icons.every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('keeps the bookmark name stable while the pressed state changes', async () => {
    const user = userEvent.setup();
    signInAsStudent();
    renderApp();
    const bookmark = screen.getByRole('button', {
      name: 'Guardar material: Un mundo de ecosistemas',
    });
    expect(bookmark.getAttribute('aria-pressed')).toBe('false');
    await user.click(bookmark);
    expect(bookmark.getAttribute('aria-pressed')).toBe('true');
    expect(bookmark.getAttribute('aria-label')).toBe('Guardar material: Un mundo de ecosistemas');
    await user.click(bookmark);
    expect(bookmark.getAttribute('aria-pressed')).toBe('false');
  });

  it('associates switch descriptions and persists the chosen theme', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: /Accesibilidad/ }));
    const dialog = screen.getByRole('dialog', { name: 'Preferencias de accesibilidad' });
    for (const control of within(dialog).getAllByRole('switch')) {
      const description = document.getElementById(control.getAttribute('aria-describedby'));
      expect(description?.textContent.length).toBeGreaterThan(10);
    }
    await user.click(within(dialog).getByRole('radio', { name: 'Oscuro' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(initialPrefs().theme).toBe('dark');
    await user.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(initialPrefs()).toEqual(DEFAULTS);
  });

  it('anuncia y activa el atajo Alt+A del menú de accesibilidad', async () => {
    renderApp();
    const trigger = screen.getByRole('button', { name: /Accesibilidad/ });
    expect(trigger.getAttribute('aria-keyshortcuts')).toBe('Alt+A');
    expect(trigger.textContent).toContain('Alt+A');
    expect(document.getElementById(trigger.getAttribute('aria-describedby')).textContent).toContain(
      'Alt+A',
    );

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', altKey: true, bubbles: true }));
    expect(
      await screen.findByRole('dialog', { name: 'Preferencias de accesibilidad' }),
    ).toBeTruthy();
  });
});

describe('navigation and stored data', () => {
  it('opens a copied library URL and follows browser history changes', async () => {
    const user = userEvent.setup();
    signInAsStudent();
    window.history.replaceState(null, '', '/#/biblioteca');
    renderApp();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Biblioteca');
    await user.click(
      within(screen.getByRole('navigation', { name: 'Navegación principal' })).getByRole('link', {
        name: 'Guardados',
      }),
    );
    await waitFor(() => expect(window.location.hash).toBe('#/guardados'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Guardados'),
    );
    window.history.back();
    await waitFor(() => expect(window.location.hash).toBe('#/biblioteca'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Biblioteca'),
    );
    window.history.forward();
    await waitFor(() => expect(window.location.hash).toBe('#/guardados'));
  });

  it('filters accented titles when the query has no accent', async () => {
    const user = userEvent.setup();
    signInAsStudent();
    window.history.replaceState(null, '', '/#/biblioteca');
    renderApp();
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar materiales por título o asignatura' }),
      'geometria',
    );
    expect(screen.getByRole('link', { name: 'La geometría a tu alrededor' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Un mundo de ecosistemas' })).toBeNull();
  });

  it('tolerates corrupt or invalid preferences and unknown routes', () => {
    localStorage.setItem('incluaula.preferences.v1', '{broken');
    expect(initialPrefs()).toEqual(DEFAULTS);
    localStorage.setItem(
      'incluaula.preferences.v1',
      JSON.stringify({ theme: 'invalid', size: 800 }),
    );
    expect(initialPrefs()).toEqual(DEFAULTS);
    expect(pageFromHash('#/unknown')).toBe('home');
  });

  it('parses the subject, task and grading routes', () => {
    expect(routeFromHash('#/materias')).toEqual({ page: 'subjects' });
    expect(routeFromHash('#/materia/matematicas')).toEqual({
      page: 'subject',
      param: 'matematicas',
    });
    expect(routeFromHash('#/materia/matematicas/calificaciones')).toEqual({
      page: 'gradebook',
      param: 'matematicas',
    });
    expect(routeFromHash('#/tarea/geometria')).toEqual({ page: 'task', param: 'geometria' });
    expect(routeFromHash('#/tarea/geometria/entregas')).toEqual({
      page: 'submissions',
      param: 'geometria',
    });
    expect(routeFromHash('#/calificar/abc-123')).toEqual({ page: 'grade', param: 'abc-123' });
    expect(routeFromHash('#/nueva-tarea')).toEqual({ page: 'newTask' });
    expect(routeFromHash('#/nueva-tarea/matematicas')).toEqual({
      page: 'newTask',
      param: 'matematicas',
    });
    expect(pageFromHash('#/tarea/../x')).toBe('home');
  });
});

describe('material formats', () => {
  it('recognises audio links, also relative ones, and plays them as audio', () => {
    expect(isAudioUrl('/media/canto-del-mirlo.mp3')).toBe(true);
    expect(isAudioUrl('https://example.org/clase.M4A?v=2')).toBe(true);
    expect(isAudioUrl('https://www.youtube.com/watch?v=abc123def45')).toBe(false);
    expect(isAudioUrl('')).toBe(false);
    expect(materialFormat({ videoUrl: '/media/fabula.mp3' }).id).toBe('audio');
    expect(materialFormat({ videoUrl: 'https://vimeo.com/123' }).id).toBe('video');
  });

  it('ships example materials of every kind, with a working link for media', () => {
    const kinds = new Set(exampleMaterials.map((m) => m.kind));
    expect([...kinds].sort()).toEqual(['Actividad', 'Audio', 'Lectura', 'Video']);
    for (const m of exampleMaterials.filter((x) => ['Video', 'Audio'].includes(x.kind))) {
      expect(m.videoUrl).toBeTruthy();
      expect(m.body.length).toBeGreaterThan(80);
    }
  });
});
