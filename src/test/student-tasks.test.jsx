import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'framer-motion';
import App from '../App.jsx';
import { createDemoCourse, resetCourseDemo } from '../api/course-demo.js';
import { groupPending } from '../features/course/AgendaPage.jsx';
import { CourseContext } from '../features/course/shared.jsx';
import { TaskPage } from '../features/course/TaskPage.jsx';

const STUDENT = { id: 'demo-visual', nombre: 'Sofía Valdivieso', rol: 'estudiante' };

/** App con el modo de ejemplo activado y el servidor apagado. */
function renderApp(hash, user = STUDENT) {
  localStorage.setItem('incluaula.auth_session', JSON.stringify({ user }));
  localStorage.setItem('incluaula.course-demo-on.v1', 'true');
  window.history.replaceState(null, '', `/${hash}`);
  globalThis.fetch = vi.fn(async () => {
    throw new TypeError('offline');
  });
  return render(
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>,
  );
}

const renderTask = (course, materialId, user = STUDENT) => {
  const announce = vi.fn();
  render(
    <CourseContext.Provider value={course}>
      <TaskPage materialId={materialId} user={user} announce={announce} />
    </CourseContext.Provider>,
  );
  return announce;
};

beforeEach(() => resetCourseDemo());

describe('vista del estudiante con datos de ejemplo', () => {
  it('lists subjects with pending tasks and the next due date, without a server', async () => {
    renderApp('#/materias');
    const cards = await screen.findByRole('list', { name: 'Materias' }, { timeout: 3000 });
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByRole('link', { name: 'Materias' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      screen.getByRole('switch', { name: 'Datos de ejemplo' }).getAttribute('aria-checked'),
    ).toBe('true');
    const math = within(cards).getByRole('link', { name: 'Matemáticas' }).closest('li');
    expect(within(math).getByText('1 tarea pendiente')).toBeTruthy();
    expect(within(math).getByText(/Vence el/)).toBeTruthy();
    const science = within(cards).getByRole('link', { name: 'Ciencias naturales' }).closest('li');
    expect(within(science).getByText('Nada pendiente')).toBeTruthy();
  });

  it('groups pending tasks by urgency on the agenda', async () => {
    renderApp('#/pendientes');
    expect(await screen.findByRole('heading', { name: /^Esta semana/ })).toBeTruthy();
    const week = screen.getByRole('heading', { name: /^Esta semana/ }).closest('section');
    expect(within(week).getByRole('link', { name: 'La geometría a tu alrededor' })).toBeTruthy();
    // La devuelta para corregir también está pendiente.
    expect(within(week).getByText('Devuelta para corregir')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Dibuja una cadena alimentaria' })).toBeNull();
  });

  it('shows the subject tabs with tasks grouped by state and the grades', async () => {
    const user = userEvent.setup();
    renderApp('#/materia/ciencias-naturales');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ciencias naturales' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Calificadas (1)' })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Calificaciones' }));
    const row = screen.getByRole('row', { name: /Dibuja una cadena alimentaria/ });
    expect(within(row).getByText('9 / 10')).toBeTruthy();
  });
});

describe('entregar una tarea', () => {
  it('requires an answer, submits it and shows it as delivered', async () => {
    const user = userEvent.setup();
    const course = createDemoCourse({ teacher: false });
    const announce = renderTask(course, 'geometria');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'La geometría a tu alrededor' }),
    ).toBeTruthy();
    expect(screen.getByText('Pendiente')).toBeTruthy();
    expect(screen.getByText('Encuentra tres objetos de cada forma')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Entregar tarea' }));
    const textarea = screen.getByLabelText('Tu respuesta');
    expect(
      await screen.findByText('Escribe tu respuesta o adjunta un archivo antes de entregar.'),
    ).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(textarea));

    await user.type(textarea, 'Círculos: reloj, plato y moneda.');
    await user.click(screen.getByRole('button', { name: 'Entregar tarea' }));
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith('Tarea entregada. Tu docente la calificará pronto.'),
    );
    expect(screen.getByText('Entregada')).toBeTruthy();
    expect(screen.getByText('Círculos: reloj, plato y moneda.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cambiar mi entrega' })).toBeTruthy();
    expect(await screen.findByText(/Los comentarios se abren cuando/)).toBeTruthy();
  });

  it('shows the published grade with the rubric and lets the student comment', async () => {
    const user = userEvent.setup();
    const course = createDemoCourse({ teacher: false });
    renderTask(course, 'demo-cadena');

    const grade = await screen.findByRole('region', { name: 'Calificación' });
    expect(within(grade).getByText('9').tagName).toBe('STRONG');
    expect(
      within(grade).getByRole('rowheader', { name: 'Tiene al menos tres seres vivos' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cambiar mi entrega' })).toBeNull();

    expect(await screen.findByText('¿Qué otro animal podría comerse a la garza?')).toBeTruthy();
    await user.type(screen.getByLabelText('Responder'), 'Un águila.');
    await user.click(screen.getByRole('button', { name: 'Enviar comentario' }));
    expect(await screen.findByText('Un águila.')).toBeTruthy();
  });

  it('keeps a draft grade hidden until the teacher publishes it', async () => {
    const teacher = createDemoCourse({ teacher: true });
    await teacher.saveGrade('demo-e-final', {
      score: null,
      feedback: 'Buen final.',
      criteria: [{ score: 3 }, { score: 4 }, { score: 2 }],
      source: 'manual',
      publish: false,
    });
    const student = createDemoCourse({ teacher: false });
    expect((await student.myEntrega('otro-final')).grade).toBeNull();
    expect((await student.myEntrega('otro-final')).aiDraft).toBeUndefined();

    await teacher.saveGrade('demo-e-final', {
      score: null,
      feedback: 'Buen final.',
      criteria: [{ score: 3 }, { score: 4 }, { score: 2 }],
      source: 'manual',
      publish: true,
    });
    const after = createDemoCourse({ teacher: false });
    expect((await after.myEntrega('otro-final')).grade).toMatchObject({
      score: 9,
      feedback: 'Buen final.',
    });
  });

  it('asks a returned submission to be corrected and resubmitted', async () => {
    const user = userEvent.setup();
    const course = createDemoCourse({ teacher: false });
    renderTask(course, 'mapa-barrio');

    expect(await screen.findByRole('heading', { name: 'Indicaciones del docente' })).toBeTruthy();
    expect(screen.getByText(/te devolvió la tarea/)).toBeTruthy();
    const textarea = screen.getByLabelText('Tu respuesta');
    await user.type(textarea, ' El centro de salud.');
    await user.click(screen.getByRole('button', { name: 'Volver a entregar' }));
    expect(await screen.findByText('Entregada')).toBeTruthy();
  });
});

describe('pendientes', () => {
  it('sorts by urgency and leaves undated tasks last', () => {
    const now = new Date('2026-12-04T12:00:00Z').getTime();
    const item = (id, dueAt) => ({ task: { id, dueAt } });
    const groups = groupPending(
      [
        item('later', '2026-12-30T00:00:00Z'),
        item('none', null),
        item('late', '2026-12-01T00:00:00Z'),
        item('soon2', '2026-12-09T00:00:00Z'),
        item('soon1', '2026-12-05T00:00:00Z'),
      ],
      now,
    );
    expect(groups.map(([key, , list]) => [key, list.map((i) => i.task.id)])).toEqual([
      ['late', ['late']],
      ['week', ['soon1', 'soon2']],
      ['later', ['later']],
      ['undated', ['none']],
    ]);
  });
});
