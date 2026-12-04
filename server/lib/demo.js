// Respuestas deterministas para el modo demo (sin clave de API ni red).
// Sirven para probar la interfaz y los flujos de revisión, no para enseñar.

const STOPWORDS = new Set(
  `a al algo ante antes como con contra cual cuando de del desde donde durante e el ella ellas
  ellos en entre era es esa ese eso esta este esto estos estas fue ha hay la las le les lo los
  mas más me mi muy no nos o otra otro para pero por porque que qué se sea ser si sí sin sobre
  son su sus también tan te tiene tienen todo todos tu un una uno unos unas y ya`.split(/\s+/),
);

export function sentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?¿¡])\s+(?=[A-ZÁÉÍÓÚÑ¿¡0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function words(text) {
  return text.toLocaleLowerCase('es').match(/[a-záéíóúüñ]+/g) ?? [];
}

function truncateWords(text, max) {
  const list = text.split(/\s+/);
  return list.length <= max ? text : `${list.slice(0, max).join(' ')}…`;
}

export const demo = {
  summary({ text }) {
    const list = sentences(text);
    const half = Math.ceil(list.length / 2);
    const groups = [list.slice(0, Math.min(half, 3)), list.slice(half, half + 3)].filter(
      (g) => g.length,
    );
    return {
      sections: groups.map((points, i) => ({
        heading: i === 0 ? 'Idea de partida' : 'Para seguir',
        points: points.map((p) => truncateWords(p, 25)),
      })),
      keyIdeas: list.slice(0, 2).map((p) => truncateWords(p, 20)),
    };
  },

  glossary({ text }) {
    const counts = new Map();
    for (const w of words(text)) {
      if (w.length >= 9 && !STOPWORDS.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    const terms = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .slice(0, 5)
      .map(([term]) => ({
        term,
        definition: `Definición de ejemplo para «${term}». El docente debe escribir la definición real.`,
        example: 'Ejemplo cotidiano pendiente de revisión.',
      }));
    return { terms };
  },

  plain({ text }) {
    const simplified = sentences(text)
      .flatMap((s) => s.split(/,\s+(?:que|porque|aunque|y|pero)\s+/i))
      .map((s) => s.trim().replace(/[,;:]$/, ''))
      .map((s) => (/[.!?]$/.test(s) ? s : `${s}.`))
      .map((s) => s.charAt(0).toLocaleUpperCase('es') + s.slice(1))
      .join('\n');
    return {
      simplified,
      changes: [
        'Modo demo: se dividieron las frases largas. Revisa el resultado antes de publicarlo.',
      ],
    };
  },

  altText({ context }) {
    return {
      kind: 'otro',
      short: 'Descripción pendiente: el modo demo no analiza imágenes.',
      long: `Modo demo: escribe aquí qué muestra la imagen y por qué es importante para la clase.${
        context ? ` Contexto indicado: ${context}` : ''
      }`,
      dataPoints: [],
    };
  },
};

/** Palabras de contenido de un texto, sin tildes, para comparar consigna y entrega. */
const keywords = (text) =>
  new Set(
    words(text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
      .filter((w) => w.length > 3 && !STOPWORDS.has(w))
      .map((w) => w.slice(0, 6)),
  );

const half = (n) => Math.round(n * 2) / 2;

/**
 * Nota de ejemplo: mide cuánto de la consigna aparece en la entrega y su extensión.
 * No evalúa de verdad; sirve para probar el recorrido de calificar.
 */
demo.grade = ({ instructions, rubric, maxPoints, text }) => {
  const answer = keywords(text);
  const coverage = (reference) => {
    const ref = [...keywords(reference)];
    if (!ref.length) return 0.5;
    return ref.filter((w) => answer.has(w)).length / ref.length;
  };
  const length = Math.min(1, (text.match(/\S+/g) ?? []).length / 40);
  const ratio = (reference) => Math.min(1, 0.35 + 0.4 * length + 0.6 * coverage(reference));
  const criteria = rubric.map((item) => {
    const r = ratio(`${item.criterion} ${instructions}`);
    return {
      criterion: item.criterion,
      score: half(item.points * r),
      comment:
        r > 0.8
          ? 'Cumple este criterio.'
          : r > 0.55
            ? 'Lo cumple en parte; falta un poco más de detalle.'
            : 'No se ve claro en la entrega.',
    };
  });
  const score = rubric.length
    ? criteria.reduce((sum, c) => sum + c.score, 0)
    : half(maxPoints * ratio(instructions));
  return {
    criteria,
    score,
    feedback: `Modo demo: nota calculada por coincidencia de palabras con la consigna. ${
      score >= maxPoints * 0.7
        ? 'La entrega responde a lo que se pedía.'
        : 'A la entrega le faltan partes de la consigna.'
    } Revisa y corrige antes de publicar.`,
  };
};

export { STOPWORDS };
