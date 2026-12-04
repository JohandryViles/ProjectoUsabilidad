// Materiales de ejemplo con los que arranca la biblioteca. Conservan los ids de la
// primera versión para que sigan valiendo las adaptaciones y transcripciones guardadas.
// supabase/schema.sql inserta estos mismos datos; si cambias uno, cambia los dos.

const CREATED_AT = '2026-11-01T12:00:00.000Z';

/** Materias de ejemplo. Agrupan los materiales y las tareas en la vista por materias. */
export const SEED_MATERIAS = [
  {
    id: 'ciencias-naturales',
    name: 'Ciencias naturales',
    description: 'Seres vivos, ecosistemas y el mundo que nos rodea.',
    color: 'verde',
  },
  {
    id: 'lengua-literatura',
    name: 'Lengua y literatura',
    description: 'Lectura, escritura y las historias que compartimos.',
    color: 'violeta',
  },
  {
    id: 'matematicas',
    name: 'Matemáticas',
    description: 'Números, formas y patrones de la vida cotidiana.',
    color: 'azul',
  },
  {
    id: 'estudios-sociales',
    name: 'Estudios sociales',
    description: 'Comunidad, convivencia y participación.',
    color: 'ambar',
  },
].map((materia) => ({ ...materia, createdBy: null, createdAt: CREATED_AT }));

/** Campos de tarea de un material que no recibe entregas. */
const NO_TASK = {
  dueAt: null,
  maxPoints: 10,
  rubric: [],
  acceptsSubmissions: false,
  gradingMode: 'manual',
};

export const SEED_MATERIALS = [
  {
    id: 'ecosistemas',
    title: 'Un mundo de ecosistemas',
    subject: 'Ciencias naturales',
    materiaId: 'ciencias-naturales',
    kind: 'Lectura',
    description:
      'Una introducción a los seres vivos y las relaciones que construyen con su entorno.',
    body: 'Un ecosistema es un lugar donde viven seres vivos que se relacionan entre sí y con su entorno. El entorno incluye el agua, el suelo, la luz y la temperatura.\n\nLas plantas producen su alimento con la luz del sol. Algunos animales comen plantas y otros comen a esos animales. Esa cadena se llama cadena alimentaria.\n\nCuando una parte del ecosistema cambia, por ejemplo si se seca un río, cambian también los seres vivos que dependen de ella.',
  },
  {
    id: 'historias',
    title: 'Historias que nos conectan',
    subject: 'Lengua y literatura',
    materiaId: 'lengua-literatura',
    kind: 'Lectura',
    description:
      'Un espacio para descubrir cómo las historias nos ayudan a entender otras perspectivas.',
    body: 'Una historia tiene personajes, un lugar y algo que les pasa. Al leerla o escucharla nos ponemos en el lugar de otra persona.\n\nEn esta clase leemos un relato corto y conversamos sobre qué sintió cada personaje y por qué actuó así.',
  },
  {
    id: 'geometria',
    title: 'La geometría a tu alrededor',
    subject: 'Matemáticas',
    materiaId: 'matematicas',
    kind: 'Actividad',
    description: 'Formas y patrones que podemos reconocer en los objetos de la vida cotidiana.',
    body: 'Busca en tu casa o en el aula tres objetos con forma de círculo, tres con forma de cuadrado y tres con forma de triángulo.\n\nAnota cuántos lados y cuántas esquinas tiene cada forma. El círculo no tiene lados rectos ni esquinas.\n\nAl final, dibuja un patrón que repita dos de esas formas.',
    dueAt: '2027-01-15T23:59:00.000Z',
    maxPoints: 10,
    rubric: [
      { criterion: 'Encuentra tres objetos de cada forma', points: 4 },
      { criterion: 'Cuenta bien los lados y las esquinas', points: 4 },
      { criterion: 'Dibuja un patrón con dos formas', points: 2 },
    ],
    acceptsSubmissions: true,
    gradingMode: 'ia',
  },
  {
    id: 'comunidad',
    title: 'Construimos comunidad',
    subject: 'Estudios sociales',
    materiaId: 'estudios-sociales',
    kind: 'Lectura',
    description:
      'Ideas para reconocer nuestras diferencias y construir espacios donde todas las personas participen.',
    body: 'Una comunidad es un grupo de personas que comparten un lugar o un objetivo, como el barrio, la escuela o un equipo.\n\nEn una comunidad cada persona aporta algo distinto. Para que todas participen hay que escuchar, turnarse para hablar y adaptar las actividades cuando alguien lo necesita.',
  },
  {
    id: 'otro-final',
    title: 'Escribe otro final',
    subject: 'Lengua y literatura',
    materiaId: 'lengua-literatura',
    kind: 'Actividad',
    description: 'Imagina un final distinto para el relato que leímos en clase.',
    body: 'Piensa en el relato que leímos en clase. Escribe un final diferente en 5 a 10 frases.\n\nCuenta qué hace el personaje principal y cómo se siente. Usa al menos dos palabras que describan emociones.',
    dueAt: '2027-01-22T23:59:00.000Z',
    maxPoints: 10,
    rubric: [
      { criterion: 'El final tiene entre 5 y 10 frases', points: 3 },
      { criterion: 'Cuenta qué hace el personaje y cómo se siente', points: 4 },
      { criterion: 'Usa al menos dos palabras de emociones', points: 3 },
    ],
    acceptsSubmissions: true,
    gradingMode: 'manual',
  },
  {
    id: 'mapa-barrio',
    title: 'El mapa de mi barrio',
    subject: 'Estudios sociales',
    materiaId: 'estudios-sociales',
    kind: 'Actividad',
    description: 'Reconoce los lugares de tu comunidad y quién trabaja en ellos.',
    body: 'Nombra tres lugares de tu barrio donde las personas se ayudan, por ejemplo una tienda, un parque o un centro de salud.\n\nPara cada lugar, escribe quién trabaja allí y cómo ayuda a la comunidad. Puedes adjuntar una foto de un dibujo o un mapa.',
    dueAt: '2026-12-11T23:59:00.000Z',
    maxPoints: 10,
    rubric: [
      { criterion: 'Nombra tres lugares del barrio', points: 3 },
      { criterion: 'Explica quién trabaja en cada lugar', points: 4 },
      { criterion: 'Cuenta cómo ayuda cada lugar a la comunidad', points: 3 },
    ],
    acceptsSubmissions: true,
    gradingMode: 'ia',
  },
].map((material) => ({
  ...NO_TASK,
  ...material,
  videoUrl: '',
  fileAlt: '',
  fileDescription: '',
  filePath: null,
  fileType: null,
  fileName: null,
  isExample: true,
  createdBy: null,
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
}));
