import { ArrowRight, Contrast, FilePlus2, Keyboard, Library, Type } from './icons.jsx';
import { TEXT_SIZES } from '../preferences.js';
import { PAGE_HASH } from '../hooks/useNavigation.js';

const SIZE_NAMES = { 100: 'normal', 112: 'grande', 125: 'muy grande', 150: 'extra grande' };

const WHAT_YOU_GET = [
  [
    'Estudiantes',
    'El material de cada clase con su transcripción, un resumen en lenguaje claro, glosario, lectura fácil y pictogramas, solo cuando el docente los ha revisado.',
  ],
  [
    'Docentes',
    'Suben un PDF, una imagen, un video o un texto. La IA propone los apoyos y el docente los corrige y publica con una sola confirmación.',
  ],
  [
    'Ajustes',
    'Tres temas de color, cuatro tamaños de texto, letra más legible, guía de lectura, lectura en voz alta y subtítulos grandes.',
  ],
];

/** Inicio: presentación sin sesión; con sesión, accesos directos según el rol. */
export function HomeIntro({ prefs, navigate, update, setModal, user }) {
  return (
    <>
      {!user && (
        <section className="intro" aria-label="Qué es IncluAula">
          <div className="intro-actions">
            <button className="button primary" onClick={() => navigate('register')}>
              Crear cuenta <ArrowRight size={18} />
            </button>
            <button className="button secondary" onClick={() => navigate('login')}>
              Iniciar sesión
            </button>
          </div>
          <dl className="intro-list">
            {WHAT_YOU_GET.map(([term, text]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {user?.rol === 'docente' && (
        <div className="intro-actions">
          <a className="button primary" href={PAGE_HASH.tools}>
            <FilePlus2 size={18} /> Subir material
          </a>
          <a className="button secondary" href={PAGE_HASH.library}>
            <Library size={18} /> Ver la biblioteca
          </a>
        </div>
      )}

      <section className="comfort-bar" aria-labelledby="comfort-title">
        <div className="comfort-title">
          <h2 id="comfort-title">Ajustes rápidos</h2>
          <p>El resto está en «Accesibilidad» (Alt + A).</p>
        </div>
        <div className="quick-options">
          <button
            onClick={() =>
              update('size', TEXT_SIZES[(TEXT_SIZES.indexOf(prefs.size) + 1) % TEXT_SIZES.length])
            }
          >
            <Type size={19} />
            <span>
              Texto <strong>{SIZE_NAMES[prefs.size]}</strong>
            </span>
          </button>
          <button
            aria-pressed={prefs.theme === 'contrast'}
            onClick={() => update('theme', prefs.theme === 'contrast' ? 'light' : 'contrast')}
          >
            <Contrast size={19} />
            <span>Alto contraste</span>
            <span className={`mini-switch ${prefs.theme === 'contrast' ? 'on' : ''}`} />
          </button>
          <button className="all-settings" onClick={() => setModal('preferences')}>
            Todos los ajustes <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </>
  );
}

/** Nota final del inicio: la app se usa entera con teclado. */
export function KeyboardNote({ setModal }) {
  return (
    <p className="keyboard-note">
      <Keyboard size={18} />
      <span>
        Todo se puede usar con teclado: <kbd>Tab</kbd> para avanzar y <kbd>Enter</kbd> para activar.
      </span>
      <button className="text-button" onClick={() => setModal('help')}>
        Ver los atajos
      </button>
    </p>
  );
}
