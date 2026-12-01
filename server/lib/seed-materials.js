// Materiales de ejemplo con los que arranca la biblioteca. Conservan los ids de la
// primera versión para que sigan valiendo las adaptaciones y transcripciones guardadas.
// supabase/schema.sql inserta estos mismos datos; si cambias uno, cambia los dos.

const CREATED_AT = '2026-11-01T12:00:00.000Z';

export const SEED_MATERIALS = [
  {
    id: 'ecosistemas',
    title: 'Un mundo de ecosistemas',
    subject: 'Ciencias naturales',
    kind: 'Lectura',
    description:
      'Una introducción a los seres vivos y las relaciones que construyen con su entorno.',
    body: 'Un ecosistema es un lugar donde viven seres vivos que se relacionan entre sí y con su entorno. El entorno incluye el agua, el suelo, la luz y la temperatura.\n\nLas plantas producen su alimento con la luz del sol. Algunos animales comen plantas y otros comen a esos animales. Esa cadena se llama cadena alimentaria.\n\nCuando una parte del ecosistema cambia, por ejemplo si se seca un río, cambian también los seres vivos que dependen de ella.',
  },
  {
    id: 'historias',
    title: 'Historias que nos conectan',
    subject: 'Lengua y literatura',
    kind: 'Lectura',
    description:
      'Un espacio para descubrir cómo las historias nos ayudan a entender otras perspectivas.',
    body: 'Una historia tiene personajes, un lugar y algo que les pasa. Al leerla o escucharla nos ponemos en el lugar de otra persona.\n\nEn esta clase leemos un relato corto y conversamos sobre qué sintió cada personaje y por qué actuó así.',
  },
  {
    id: 'geometria',
    title: 'La geometría a tu alrededor',
    subject: 'Matemáticas',
    kind: 'Actividad',
    description: 'Formas y patrones que podemos reconocer en los objetos de la vida cotidiana.',
    body: 'Busca en tu casa o en el aula tres objetos con forma de círculo, tres con forma de cuadrado y tres con forma de triángulo.\n\nAnota cuántos lados y cuántas esquinas tiene cada forma. El círculo no tiene lados rectos ni esquinas.\n\nAl final, dibuja un patrón que repita dos de esas formas.',
  },
  {
    id: 'comunidad',
    title: 'Construimos comunidad',
    subject: 'Estudios sociales',
    kind: 'Lectura',
    description:
      'Ideas para reconocer nuestras diferencias y construir espacios donde todas las personas participen.',
    body: 'Una comunidad es un grupo de personas que comparten un lugar o un objetivo, como el barrio, la escuela o un equipo.\n\nEn una comunidad cada persona aporta algo distinto. Para que todas participen hay que escuchar, turnarse para hablar y adaptar las actividades cuando alguien lo necesita.',
  },
].map((material) => ({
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
