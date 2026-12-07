import {
  ArrowRight,
  BookA,
  BookOpen,
  Captions,
  Check,
  CircleCheck,
  ClipboardCheck,
  ClipboardPlus,
  Contrast,
  FilePlus2,
  FileText,
  GraduationCap,
  Keyboard,
  Library,
  ScrollText,
  Shapes,
  Type,
  Volume2,
} from './icons.jsx';
import { TEXT_SIZES } from '../preferences.js';
import { PAGE_HASH } from '../hooks/useNavigation.js';

const SIZE_NAMES = { 100: 'normal', 112: 'grande', 125: 'muy grande', 150: 'extra grande' };

const STEPS = [
  ['El docente sube su material', 'Un PDF, una imagen, un video o un texto, dentro de su materia.'],
  [
    'La IA prepara los apoyos',
    'Resumen claro, glosario, lectura fácil, pictogramas y transcripción.',
  ],
  ['El docente revisa y publica', 'Nada llega al estudiante sin su confirmación.'],
  ['El estudiante aprende y entrega', 'Recibe su nota con comentarios y puede responder.'],
];

const ROLES = [
  {
    id: 'role-students',
    title: 'Para estudiantes',
    icon: GraduationCap,
    items: [
      'Tus materias con las tareas pendientes y su fecha límite.',
      'Cada material con los apoyos que necesitas.',
      'Entregas en texto o con una foto de tu trabajo.',
      'Tu nota con el desglose de la rúbrica y los comentarios.',
    ],
  },
  {
    id: 'role-teachers',
    title: 'Para docentes',
    icon: ClipboardCheck,
    items: [
      'Apoyos de accesibilidad generados en segundos.',
      'Tareas con fecha límite y rúbrica.',
      'Calificación manual o con una propuesta de la IA que tú revisas.',
      'Libro de calificaciones por materia, exportable a CSV.',
    ],
  },
];

const SUPPORTS = [
  [ScrollText, 'Transcripción'],
  [FileText, 'Resumen claro'],
  [BookA, 'Glosario'],
  [Type, 'Lectura fácil'],
  [Shapes, 'Pictogramas'],
  [Captions, 'Subtítulos'],
  [Volume2, 'Lectura en voz alta'],
];

/**
 * Ilustración de la portada: una tarjeta de material con sus apoyos, dibujada con la propia
 * interfaz. Es decorativa (aria-hidden): el texto de al lado ya lo explica.
 */
function HeroVisual() {
  return (
    <div className="hero-visual" aria-hidden="true">
      <span className="hero-ring" />
      <span className="hero-blob" />
      <div className="hero-card">
        <div className="hero-card-cover">
          <BookOpen size={52} />
        </div>
        <span className="hero-card-subject">Ciencias naturales</span>
        <span className="hero-card-title">Un mundo de ecosistemas</span>
        <span className="hero-card-chips">
          <span>
            <FileText size={14} /> Resumen claro
          </span>
          <span>
            <BookA size={14} /> Glosario
          </span>
          <span>
            <Shapes size={14} /> Pictogramas
          </span>
        </span>
      </div>
      <span className="hero-float hero-float-a">
        <Type size={18} /> Texto más grande
      </span>
      <span className="hero-float hero-float-b">
        <CircleCheck size={18} /> Revisado por el docente
      </span>
    </div>
  );
}

/** Inicio: presentación sin sesión; con sesión, accesos directos según el rol. */
export function HomeIntro({ prefs, navigate, update, setModal, user, heading }) {
  return (
    <>
      {!user && (
        <div className="intro">
          <section className="home-hero" aria-labelledby="home-title">
            <div className="home-hero-text">
              <h1 id="home-title">{heading.title}</h1>
              <p>{heading.intro}</p>
              <div className="intro-actions">
                <button className="button primary" onClick={() => navigate('register')}>
                  Crear cuenta <ArrowRight size={18} />
                </button>
                <button className="button secondary" onClick={() => navigate('login')}>
                  Iniciar sesión
                </button>
              </div>
            </div>
            <HeroVisual />
          </section>

          <section className="intro-block" aria-labelledby="how-title">
            <h2 id="how-title">Cómo funciona</h2>
            <ol className="how-steps">
              {STEPS.map(([title, text]) => (
                <li key={title}>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          </section>

          <div className="intro-roles">
            {ROLES.map(({ id, title, icon: Icon, items }) => (
              <section key={id} className="intro-role" aria-labelledby={id}>
                <h2 id={id}>
                  <Icon size={20} /> {title}
                </h2>
                <ul>
                  {items.map((item) => (
                    <li key={item}>
                      <Check size={16} /> <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <section className="intro-block" aria-labelledby="supports-title">
            <h2 id="supports-title">Apoyos de cada material</h2>
            <ul className="support-chips">
              {SUPPORTS.map(([Icon, label]) => (
                <li key={label}>
                  <Icon size={16} /> {label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {user?.rol === 'docente' && (
        <div className="intro-actions">
          <a className="button primary" href={PAGE_HASH.tools}>
            <FilePlus2 size={18} /> Subir material
          </a>
          <a className="button secondary" href={PAGE_HASH.newTask}>
            <ClipboardPlus size={18} /> Crear una tarea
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
