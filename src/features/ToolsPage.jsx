import { useId, useRef, useState } from 'react';
import { useApiMode } from '../api/client.js';
import { materials } from '../data/materials.js';
import { Captions, ImageIcon, ScrollText, Shapes, Wand2 } from '../components/icons.jsx';
import { TextField } from './common.jsx';
import { AltTextPanel } from './AltTextPanel.jsx';
import { LiveCaptions } from './LiveCaptions.jsx';
import { PictogramPanel } from './PictogramView.jsx';
import { PlainLanguagePanel } from './PlainLanguagePanel.jsx';
import { SummaryGlossaryPanel } from './SummaryGlossaryPanel.jsx';

const MODE_TEXT = {
  checking: 'Comprobando la conexión con el servidor…',
  gemini: 'Conectado a Gemini Flash. Revisa las sugerencias antes de publicar.',
  claude: 'Conectado a la IA (Claude). Las sugerencias son reales y deben revisarse.',
  demo: 'Modo demo: el servidor responde con ejemplos sin usar IA. Sirve para probar los flujos.',
  offline: 'El servidor no está disponible. Recarga la página para volver a intentarlo.',
};

const shortcuts = [
  ['resumen-glosario', 'Resumen y glosario', ScrollText],
  ['lenguaje-claro', 'Lenguaje claro', Wand2],
  ['descripcion-imagenes', 'Descripción de imágenes', ImageIcon],
  ['subtitulos', 'Subtítulos y transcripción', Captions],
  ['pictogramas', 'Pictogramas', Shapes],
];

function ToolCard({ target, icon: Icon, title, description, children }) {
  const id = useId();
  return (
    <section className="tool-card" aria-labelledby={id}>
      <div className="tool-heading">
        <span className="tool-icon">
          <Icon size={20} />
        </span>
        <div>
          <h2 id={id} data-tool={target} tabIndex={-1}>
            {title}
          </h2>
          <p>{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** Vista del docente (U2) para las funciones del integrante B. */
export function ToolsPage({ announce }) {
  const mode = useApiMode();
  const selectId = useId();
  const pageRef = useRef(null);
  const textRef = useRef(null);
  const [materialId, setMaterialId] = useState(materials[0].id);
  const [text, setText] = useState('');
  const material = materials.find((m) => m.id === materialId);

  return (
    <div className="tools-page" ref={pageRef}>
      <p className={`mode-banner mode-${mode}`} role="status">
        {MODE_TEXT[mode]}
      </p>
      <nav className="tool-shortcuts" aria-label="Ir a una herramienta">
        {shortcuts.map(([target, label, Icon]) => (
          <button
            key={target}
            type="button"
            className="button secondary"
            onClick={() => pageRef.current?.querySelector(`[data-tool="${target}"]`)?.focus()}
          >
            <Icon size={17} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      <section className="tool-card" aria-labelledby={`${selectId}-src`}>
        <h2 id={`${selectId}-src`}>Material de la clase</h2>
        <div className="field">
          <label htmlFor={selectId}>Material que verá el estudiante</label>
          <select id={selectId} value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} · {m.subject}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="Texto de la clase"
          hint="Pega aquí el contenido del curso, sin datos personales. Puedes reutilizarlo para el resumen, el glosario, el lenguaje claro y los pictogramas."
          multiline
          rows={5}
          ref={textRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </section>

      <ToolCard
        target="resumen-glosario"
        icon={ScrollText}
        title="Resumen y glosario"
        description="Usa el texto de la clase para generar un resumen o explicar sus términos. Revisa el borrador antes de publicarlo."
      >
        <SummaryGlossaryPanel
          text={text}
          onEditText={() => textRef.current?.focus()}
          title={material?.title}
          materialId={materialId}
          announce={announce}
        />
      </ToolCard>
      <ToolCard
        target="lenguaje-claro"
        icon={Wand2}
        title="Explicar más fácil"
        description="Elige un párrafo y compara la versión más sencilla con el original antes de publicarla."
      >
        <PlainLanguagePanel sourceText={text} materialId={materialId} announce={announce} />
      </ToolCard>
      <ToolCard
        target="descripcion-imagenes"
        icon={ImageIcon}
        title="Descripción de imágenes"
        description="Sube una foto, un gráfico o un diagrama del curso. Genera una descripción y compárala con la imagen antes de publicarla."
      >
        <AltTextPanel materialId={materialId} announce={announce} />
      </ToolCard>
      <ToolCard
        target="subtitulos"
        icon={Captions}
        title="Subtítulos en directo y transcripción"
        description="Inicia la captura o agrega frases a mano. Puedes corregir la transcripción, descargarla o usarla como texto de la clase."
      >
        <LiveCaptions announce={announce} materialId={materialId} onUseAsText={setText} />
      </ToolCard>

      <ToolCard
        target="pictogramas"
        icon={Shapes}
        title="Pictogramas"
        description="Usa el texto de la clase para previsualizar pictogramas de ARASAAC antes de publicar el apoyo visual."
      >
        <PictogramPanel
          sourceText={text}
          materialId={materialId}
          announce={announce}
          onEditText={() => textRef.current?.focus()}
        />
      </ToolCard>
    </div>
  );
}
