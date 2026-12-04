import { SEED_MATERIALS, SEED_MATERIAS } from '../../server/lib/seed-materials.js';

/**
 * Datos de ejemplo de materias, tareas y entregas. Tienen la misma forma que la API
 * (docs/tareas-api.md) y sirven para probar las vistas sin servidor: hay una entrega
 * en cada estado posible. Las fechas son relativas a hoy para que siempre haya
 * tareas que vencen pronto y una atrasada.
 */

const DAY = 24 * 60 * 60 * 1000;
const at = (days, hour = 23, minute = 59) => {
  const date = new Date(Date.now() + days * DAY);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

/** La cuenta de ejemplo que usa la vista del estudiante. */
export const DEMO_STUDENT = { id: 'demo-yo', name: 'Sofía Valdivieso' };

const PRIVATE_KEYS = ['filePath', 'fileType', 'fileName', 'createdBy'];
const publicMaterial = (material) => ({
  ...Object.fromEntries(Object.entries(material).filter(([key]) => !PRIVATE_KEYS.includes(key))),
  file: null,
});

export function buildCourseDemo() {
  const seeds = SEED_MATERIALS.map(publicMaterial).map((m) => {
    // Las fechas de las semillas del servidor son fijas; aquí se acercan a hoy.
    if (m.id === 'geometria') return { ...m, dueAt: at(3) };
    if (m.id === 'otro-final') return { ...m, dueAt: at(6) };
    if (m.id === 'mapa-barrio') return { ...m, dueAt: at(2) };
    return m;
  });

  const extra = [
    {
      id: 'demo-cadena',
      title: 'Dibuja una cadena alimentaria',
      subject: 'Ciencias naturales',
      materiaId: 'ciencias-naturales',
      kind: 'Actividad',
      description: 'Ordena quién come a quién en un ecosistema que conozcas.',
      body: 'Elige un ecosistema: un bosque, un río o un jardín.\n\nEscribe una cadena alimentaria con al menos tres seres vivos. Empieza por una planta y usa flechas para indicar quién come a quién.',
      dueAt: at(-5),
      maxPoints: 10,
      rubric: [
        { criterion: 'Empieza por una planta', points: 3 },
        { criterion: 'Tiene al menos tres seres vivos', points: 4 },
        { criterion: 'Las flechas van en el orden correcto', points: 3 },
      ],
      acceptsSubmissions: true,
      gradingMode: 'ia',
    },
    {
      id: 'demo-fracciones',
      title: 'Fracciones en la cocina',
      subject: 'Matemáticas',
      materiaId: 'matematicas',
      kind: 'Actividad',
      description: 'Usa una receta para practicar medios y cuartos.',
      body: 'Busca una receta con ingredientes en fracciones, como medio litro o un cuarto de taza.\n\nEscribe tres ingredientes y cuánto necesitarías para hacer el doble de la receta.',
      dueAt: at(-1),
      maxPoints: 10,
      rubric: [
        { criterion: 'Escribe tres ingredientes con fracciones', points: 4 },
        { criterion: 'Calcula bien el doble de cada uno', points: 6 },
      ],
      acceptsSubmissions: true,
      gradingMode: 'manual',
    },
    {
      id: 'demo-normas',
      title: 'Normas para escucharnos',
      subject: 'Estudios sociales',
      materiaId: 'estudios-sociales',
      kind: 'Actividad',
      description: 'Propón tres normas para que todo el grupo pueda participar.',
      body: 'Piensa en una conversación de clase. Escribe tres normas que ayuden a que todas las personas puedan hablar y ser escuchadas.',
      dueAt: at(10),
      maxPoints: 5,
      rubric: [],
      acceptsSubmissions: true,
      gradingMode: 'manual',
    },
  ].map((m) => ({
    ...m,
    videoUrl: '',
    fileAlt: '',
    fileDescription: '',
    file: null,
    isExample: true,
    createdAt: at(-20, 9, 0),
    updatedAt: at(-20, 9, 0),
  }));

  const materials = [...seeds, ...extra];

  const grade = (materialId, score, feedback, criteria, source = 'manual') => {
    const task = materials.find((m) => m.id === materialId);
    return {
      score,
      maxPoints: task.maxPoints,
      feedback,
      criteria,
      source,
      published: true,
      gradedAt: at(-2, 10, 0),
    };
  };

  const entregas = [
    // Calificada, con comentarios: la cadena alimentaria.
    {
      id: 'demo-e-cadena',
      materialId: 'demo-cadena',
      studentId: DEMO_STUDENT.id,
      studentName: DEMO_STUDENT.name,
      text: 'Elegí el río. Algas → pez pequeño → garza. Las algas hacen su alimento con la luz.',
      file: null,
      status: 'calificada',
      submittedAt: at(-6, 18, 30),
      grade: grade(
        'demo-cadena',
        9,
        'Muy bien: empezaste por una planta y las flechas están en orden. Para el 10, añade un ser vivo más.',
        [
          { criterion: 'Empieza por una planta', points: 3, score: 3, comment: 'Las algas, bien.' },
          {
            criterion: 'Tiene al menos tres seres vivos',
            points: 4,
            score: 3,
            comment: 'Tiene tres justos; uno más la haría más completa.',
          },
          {
            criterion: 'Las flechas van en el orden correcto',
            points: 3,
            score: 3,
            comment: 'Correcto.',
          },
        ],
        'ia',
      ),
      aiDraft: null,
    },
    // Entregada fuera de plazo y sin nota todavía.
    {
      id: 'demo-e-fracciones',
      materialId: 'demo-fracciones',
      studentId: DEMO_STUDENT.id,
      studentName: DEMO_STUDENT.name,
      text: 'Medio litro de leche → 1 litro. Un cuarto de taza de azúcar → media taza. Tres cuartos de taza de harina → una taza y media.',
      file: null,
      status: 'entregada',
      submittedAt: at(0, 8, 15),
      grade: null,
      aiDraft: null,
    },
    // Entregada a tiempo, esperando nota.
    {
      id: 'demo-e-final',
      materialId: 'otro-final',
      studentId: DEMO_STUDENT.id,
      studentName: DEMO_STUDENT.name,
      text: 'La niña decidió volver a casa. Tenía miedo, pero también estaba contenta. Abrazó a su abuela. Le contó todo lo que vio en el bosque. Esa noche durmió tranquila.',
      file: null,
      status: 'entregada',
      submittedAt: at(-1, 17, 0),
      grade: null,
      aiDraft: null,
    },
    // Devuelta para corregir.
    {
      id: 'demo-e-barrio',
      materialId: 'mapa-barrio',
      studentId: DEMO_STUDENT.id,
      studentName: DEMO_STUDENT.name,
      text: 'La tienda de don Luis y el parque.',
      file: null,
      status: 'devuelta',
      submittedAt: at(-3, 16, 0),
      grade: {
        score: null,
        maxPoints: 10,
        feedback:
          'Vas bien, pero faltan cosas. Nombra un tercer lugar y explica quién trabaja en cada uno. Puedes volver a entregarla.',
        criteria: [],
        source: 'manual',
        published: true,
        gradedAt: at(-2, 9, 0),
      },
      aiDraft: null,
    },
    // Entregas de otros estudiantes (las ve el docente).
    {
      id: 'demo-e-geo-mateo',
      materialId: 'geometria',
      studentId: 'demo-mateo',
      studentName: 'Mateo Benítez',
      text: 'Círculos: reloj, plato, moneda. Cuadrados: ventana, baldosa, cuaderno. Triángulos: señal, trozo de pizza, regla escuadra. El cuadrado tiene 4 lados y 4 esquinas. El triángulo tiene 3 lados y 3 esquinas. Mi patrón: círculo, triángulo, círculo, triángulo.',
      file: null,
      status: 'entregada',
      submittedAt: at(-1, 12, 0),
      grade: null,
      aiDraft: null,
    },
    {
      id: 'demo-e-geo-lucas',
      materialId: 'geometria',
      studentId: 'demo-lucas',
      studentName: 'Lucas Morales',
      text: 'Encontré una pelota y una mesa. La mesa tiene 4 esquinas.',
      file: null,
      status: 'entregada',
      submittedAt: at(0, 9, 30),
      grade: null,
      aiDraft: null,
    },
    {
      id: 'demo-e-geo-camila',
      materialId: 'geometria',
      studentId: 'demo-camila',
      studentName: 'Camila Rivas',
      text: 'Círculos: tapa, botón, rueda. Cuadrados: dado, caja, azulejo. Triángulos: tejado, percha, sándwich. Patrón: cuadrado, círculo, cuadrado, círculo.',
      file: null,
      status: 'calificada',
      submittedAt: at(-2, 19, 0),
      grade: grade('geometria', 10, 'Excelente: todas las formas y el patrón están completos.', [
        { criterion: 'Encuentra tres objetos de cada forma', points: 4, score: 4, comment: '' },
        { criterion: 'Cuenta bien los lados y las esquinas', points: 4, score: 4, comment: '' },
        { criterion: 'Dibuja un patrón con dos formas', points: 2, score: 2, comment: '' },
      ]),
      aiDraft: null,
    },
    {
      id: 'demo-e-cadena-mateo',
      materialId: 'demo-cadena',
      studentId: 'demo-mateo',
      studentName: 'Mateo Benítez',
      text: 'Hierba → conejo → zorro → águila.',
      file: null,
      status: 'calificada',
      submittedAt: at(-7, 11, 0),
      grade: grade('demo-cadena', 10, 'Perfecta, con cuatro seres vivos.', [
        { criterion: 'Empieza por una planta', points: 3, score: 3, comment: '' },
        { criterion: 'Tiene al menos tres seres vivos', points: 4, score: 4, comment: '' },
        { criterion: 'Las flechas van en el orden correcto', points: 3, score: 3, comment: '' },
      ]),
      aiDraft: null,
    },
  ].map((e) => {
    const task = materials.find((m) => m.id === e.materialId);
    return {
      ...e,
      late: Boolean(task.dueAt && e.submittedAt > task.dueAt),
      updatedAt: e.submittedAt,
    };
  });

  const comentarios = [
    {
      id: 'demo-c1',
      entregaId: 'demo-e-cadena',
      authorName: 'Prof. Alejandro Castro',
      authorRol: 'docente',
      body: '¿Qué otro animal podría comerse a la garza?',
      createdAt: at(-2, 10, 5),
    },
    {
      id: 'demo-c2',
      entregaId: 'demo-e-cadena',
      authorName: DEMO_STUDENT.name,
      authorRol: 'estudiante',
      body: 'Creo que un zorro, si la garza está en la orilla.',
      createdAt: at(-1, 16, 40),
    },
  ];

  return {
    materias: SEED_MATERIAS.map(({ id, name, description, color }) => ({
      id,
      name,
      description,
      color,
    })),
    materials,
    entregas,
    comentarios,
  };
}
