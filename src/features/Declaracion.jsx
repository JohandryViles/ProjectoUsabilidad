export function Declaracion() {
  return (
    <section className="feature-page" aria-label="Estado de accesibilidad de IncluAula">
      <p>
        IncluAula tiene como objetivo cumplir las WCAG 2.2 en el nivel AA. La conformidad está en
        evaluación.
      </p>
      <h2>Medidas incorporadas</h2>
      <ul>
        <li>Enlace para saltar al contenido, navegación por teclado e indicador de foco.</li>
        <li>
          Preferencias de contraste y tamaño del texto, guía de lectura y lectura en voz alta.
        </li>
        <li>
          Etiquetas y mensajes de error en el registro. Revisión docente de las adaptaciones
          publicadas.
        </li>
      </ul>
      <h2>Alcance y limitaciones</h2>
      <p>
        La evaluación toma como muestra el registro, el inicio de sesión, la biblioteca y las
        herramientas. Se revisa el proceso completo de registro y se documentan los resultados
        siguiendo WCAG-EM.
      </p>
      <p>
        El reconocimiento de voz depende del navegador. Si no está disponible, las frases se pueden
        escribir a mano. La biblioteca contiene materiales de ejemplo y las adaptaciones dependen de
        su publicación por el docente.
      </p>
      <h2>Contacto</h2>
      <p>
        Si encuentras una barrera, indica la pantalla, la acción y la tecnología de apoyo que usaste
        en el{' '}
        <a href="https://github.com/JohandryViles/ProjectoUsabilidad/issues/new">
          registro de incidencias del proyecto
        </a>
        . Evita incluir información personal en ese espacio público.
      </p>
    </section>
  );
}
