const processes = [
  [
    'Resumen, glosario, lenguaje claro y descripción de imágenes',
    'Sí, IA generativa',
    'El docente aprueba antes de que lo vea el estudiante',
  ],
  ['Subtítulos en vivo y dictado', 'Reconocimiento de voz del navegador', '—'],
  ['Pictogramas', 'Banco de imágenes ARASAAC, no es IA', '—'],
  ['Ajustes según tu perfil', 'Reglas fijas. Tus datos no se envían a la IA', '—'],
];

export function InfoIA() {
  return (
    <section className="feature-page" aria-label="Procesos y revisión">
      <table>
        <caption>Uso de IA y revisión por proceso</caption>
        <thead>
          <tr>
            <th scope="col">Proceso</th>
            <th scope="col">¿Usa IA?</th>
            <th scope="col">Quién lo revisa</th>
          </tr>
        </thead>
        <tbody>
          {processes.map(([process, use, reviewer]) => (
            <tr key={process}>
              <th scope="row">{process}</th>
              <td>{use}</td>
              <td>{reviewer}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Las herramientas generativas reciben material del curso. Usa textos e imágenes sin datos
        personales.
      </p>
    </section>
  );
}
