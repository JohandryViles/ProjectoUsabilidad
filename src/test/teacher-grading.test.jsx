import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CourseContext } from '../features/course/shared.jsx';
import { GradePage } from '../features/course/GradePage.jsx';
import { gradebookCsv } from '../features/course/GradebookPage.jsx';
import { SubmissionsPage } from '../features/course/SubmissionsPage.jsx';
import { MaterialForm } from '../features/prepare/MaterialForm.jsx';

const TASK = {
  id: 'geometria',
  title: 'La geometría a tu alrededor',
  subject: 'Matemáticas',
  materiaId: 'matematicas',
  kind: 'Actividad',
  body: 'Busca tres objetos de cada forma.',
  dueAt: '2027-01-15T23:59:00.000Z',
  maxPoints: 10,
  rubric: [
    { criterion: 'Encuentra los objetos', points: 6 },
    { criterion: 'Dibuja el patrón', points: 4 },
  ],
  acceptsSubmissions: true,
  gradingMode: 'ia',
};

const ENTREGA = {
  id: 'e1',
  materialId: 'geometria',
  studentId: 's1',
  studentName: 'Mateo Benítez',
  text: 'Reloj, plato y moneda. Mi patrón: círculo, triángulo.',
  file: null,
  status: 'entregada',
  late: false,
  submittedAt: '2026-12-03T12:00:00.000Z',
  updatedAt: '2026-12-03T12:00:00.000Z',
  grade: null,
  aiDraft: null,
};

function fakeCourse(overrides = {}) {
  return {
    source: 'test',
    getEntrega: vi.fn(async () => ({ entrega: ENTREGA, task: TASK })),
    listEntregas: vi.fn(async () => [
      ENTREGA,
      { ...ENTREGA, id: 'e2', studentName: 'Lucas Morales' },
    ]),
    getTask: vi.fn(async () => TASK),
    suggestGrade: vi.fn(async () => ({
      score: 8,
      criteria: [
        { criterion: 'Encuentra los objetos', points: 6, score: 5, comment: 'Faltó uno.' },
        { criterion: 'Dibuja el patrón', points: 4, score: 3, comment: 'Bien.' },
      ],
      feedback: 'Buen trabajo. Añade un objeto más.',
      source: 'demo',
      requiresReview: true,
    })),
    saveGrade: vi.fn(async () => ({})),
    returnEntrega: vi.fn(async () => ({})),
    listComments: vi.fn(async () => ({ comentarios: [], open: false })),
    addComment: vi.fn(),
    ...overrides,
  };
}

const renderWith = (course, ui) =>
  render(<CourseContext.Provider value={course}>{ui}</CourseContext.Provider>);

describe('calificar una entrega (docente)', () => {
  it('asks the AI on open when the task uses AI grading and publishes after review', async () => {
    const user = userEvent.setup();
    const course = fakeCourse();
    const announce = vi.fn();
    renderWith(course, <GradePage entregaId="e1" announce={announce} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Mateo Benítez' })).toBeTruthy();
    await waitFor(() => expect(course.suggestGrade).toHaveBeenCalledWith('e1'));
    const first = await screen.findByLabelText(/^Encuentra los objetos/);
    await waitFor(() => expect(first.value).toBe('5'));
    expect(screen.getByText(/Propuesta de la IA \(modo demo\)/)).toBeTruthy();
    expect(document.querySelector('.grade-total').textContent).toContain('8');

    await user.clear(first);
    await user.type(first, '6');
    expect(document.querySelector('.grade-total').textContent).toContain('9');

    await user.click(screen.getByRole('button', { name: 'Publicar calificación' }));
    expect(course.saveGrade).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Sí, publicar' }));
    await waitFor(() => expect(course.saveGrade).toHaveBeenCalled());
    expect(course.saveGrade.mock.calls[0]).toEqual([
      'e1',
      expect.objectContaining({
        publish: true,
        source: 'ia',
        feedback: 'Buen trabajo. Añade un objeto más.',
        criteria: [
          expect.objectContaining({ criterion: 'Encuentra los objetos', score: 6 }),
          expect.objectContaining({ criterion: 'Dibuja el patrón', score: 3 }),
        ],
      }),
    ]);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/Calificación publicada/));
    expect(
      screen
        .getByRole('link', { name: /Siguiente por calificar: Lucas Morales/ })
        .getAttribute('href'),
    ).toBe('#/calificar/e2');
  });

  it('validates each criterion and requires feedback to return a submission', async () => {
    const user = userEvent.setup();
    const course = fakeCourse({
      getEntrega: vi.fn(async () => ({
        entrega: ENTREGA,
        task: { ...TASK, gradingMode: 'manual' },
      })),
    });
    renderWith(course, <GradePage entregaId="e1" />);
    const first = await screen.findByLabelText(/^Encuentra los objetos/);
    expect(course.suggestGrade).not.toHaveBeenCalled();

    await user.type(first, '9');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText('Escribe un número de 0 a 6.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(first));
    expect(course.saveGrade).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Devolver para corregir' }));
    await user.click(screen.getByRole('button', { name: 'Sí, devolver' }));
    expect(await screen.findByText('Explica en el comentario qué debe corregir.')).toBeTruthy();
    await user.type(
      screen.getByLabelText('Comentario para el estudiante'),
      'Falta el patrón dibujado.',
    );
    await user.click(screen.getByRole('button', { name: 'Sí, devolver' }));
    await waitFor(() =>
      expect(course.returnEntrega).toHaveBeenCalledWith('e1', 'Falta el patrón dibujado.'),
    );
  });
});

describe('entregas de una tarea (docente)', () => {
  it('lists submissions with their status, filters them and suggests grades in bulk', async () => {
    const user = userEvent.setup();
    const course = fakeCourse({
      listEntregas: vi.fn(async () => [
        ENTREGA,
        {
          ...ENTREGA,
          id: 'e2',
          studentName: 'Camila Rivas',
          status: 'calificada',
          grade: { score: 10, published: true },
        },
        { ...ENTREGA, id: 'e3', studentName: 'Lucas Morales', late: true },
      ]),
    });
    const announce = vi.fn();
    renderWith(course, <SubmissionsPage materialId="geometria" announce={announce} />);

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Mateo Benítez',
      'Camila Rivas',
      'Lucas Morales',
    ]);
    expect(within(rows[2]).getByText('Entregada con retraso')).toBeTruthy();
    expect(within(rows[1]).getByText('10 / 10')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Por calificar (2)' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Sugerir nota con IA (2)' }));
    await waitFor(() => expect(course.suggestGrade).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^2 sugerencias/)),
    );
  });
});

describe('libro de calificaciones', () => {
  it('exports a CSV that Excel opens with accents and columns', () => {
    const csv = gradebookCsv({
      tasks: [{ id: 't1', title: 'Geometría', maxPoints: 10 }],
      students: [
        {
          name: 'Sofía "Sofi"',
          average: 9,
          cells: { t1: { score: 9, published: true, status: 'calificada' } },
        },
        { name: 'Mateo', average: null, cells: {} },
      ],
    });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split('\r\n')).toEqual([
      '"Estudiante";"Geometría (/10)";"Promedio /10"',
      '"Sofía ""Sofi""";"9";"9"',
      '"Mateo";"Sin entrega";""',
    ]);
  });
});

describe('tarea en el asistente', () => {
  it('sends the due date, the rubric and the grading mode of an activity', async () => {
    const user = userEvent.setup();
    const posted = [];
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const path = String(url);
      const body =
        path === '/api/materias'
          ? { materias: [{ id: 'matematicas', name: 'Matemáticas', color: 'azul' }] }
          : (posted.push(JSON.parse(init.body)), { id: 'nueva', ...JSON.parse(init.body) });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const onSaved = vi.fn();
    render(<MaterialForm submitLabel="Publicar material" onSaved={onSaved} announce={() => {}} />);

    await user.type(screen.getByLabelText('Título'), 'Formas en casa');
    await user.selectOptions(await screen.findByLabelText('Materia'), 'matematicas');
    expect(screen.getByLabelText('Asignatura').value).toBe('Matemáticas');
    await user.click(screen.getByLabelText('Actividad'));
    await user.type(screen.getByLabelText('Texto de la clase (opcional)'), 'Busca formas.');
    await user.click(screen.getByLabelText('Los estudiantes entregan esta actividad'));
    await user.click(screen.getByRole('button', { name: 'Añadir criterio' }));
    await user.click(screen.getByRole('button', { name: 'Publicar material' }));
    expect(await screen.findByText('Escribe el criterio.')).toBeTruthy();
    expect(posted).toHaveLength(0);

    await user.type(screen.getByLabelText('Criterio 1'), 'Encuentra tres formas');
    await user.type(screen.getByLabelText('Puntos del criterio 1'), '4');
    await user.type(screen.getByLabelText(/Fecha límite/), '2027-01-15T18:00');
    await user.click(screen.getByLabelText('La IA propone la nota y yo la reviso'));
    expect(screen.getByLabelText('Nota máxima').value).toBe('4');
    await user.click(screen.getByRole('button', { name: 'Publicar material' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(posted[0]).toMatchObject({
      materiaId: 'matematicas',
      kind: 'Actividad',
      acceptsSubmissions: true,
      rubric: [{ criterion: 'Encuentra tres formas', points: 4 }],
      gradingMode: 'ia',
      dueAt: new Date('2027-01-15T18:00').toISOString(),
    });
  });

  it('creates a task from «Nueva tarea» without choosing the kind or ticking the box', async () => {
    const user = userEvent.setup();
    const posted = [];
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const path = String(url);
      const body =
        path === '/api/materias'
          ? { materias: [{ id: 'matematicas', name: 'Matemáticas', color: 'azul' }] }
          : (posted.push(JSON.parse(init.body)), { id: 'nueva', ...JSON.parse(init.body) });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const onSaved = vi.fn();
    render(
      <MaterialForm
        taskMode
        initialMateriaId="matematicas"
        submitLabel="Publicar tarea"
        onSaved={onSaved}
        announce={() => {}}
      />,
    );

    // La materia elegida rellena la asignatura; no hay que elegir el tipo ni marcar la entrega.
    await waitFor(() => expect(screen.getByLabelText('Asignatura').value).toBe('Matemáticas'));
    expect(screen.queryByText('Tipo de material')).toBeNull();
    expect(screen.queryByLabelText('Los estudiantes entregan esta actividad')).toBeNull();

    await user.type(screen.getByLabelText('Título'), 'Formas en casa');
    await user.click(screen.getByRole('button', { name: 'Publicar tarea' }));
    expect(
      await screen.findByText('Escribe las instrucciones de la tarea o añade un archivo de apoyo.'),
    ).toBeTruthy();
    expect(posted).toHaveLength(0);

    await user.type(screen.getByLabelText('Instrucciones para los estudiantes'), 'Busca formas.');
    await user.click(screen.getByRole('button', { name: 'Publicar tarea' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(posted[0]).toMatchObject({
      materiaId: 'matematicas',
      kind: 'Actividad',
      acceptsSubmissions: true,
      body: 'Busca formas.',
    });
  });
});
