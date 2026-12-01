import { InfoIA } from './features/InfoIA.jsx';
import { Declaracion } from './features/Declaracion.jsx';
import { HomeIntro } from './components/HomeIntro.jsx';
import { Sidebar, Topbar, MobileNav } from './components/Layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m, MotionConfig, useReducedMotion } from 'framer-motion';
import {
  Accessibility,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  FileText,
  Home,
  Heart,
  Keyboard,
  LogIn,
  LogOut,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Wand2,
} from './components/icons.jsx';
import { ToolsPage } from './features/ToolsPage.jsx';
import { ClassroomPage } from './features/ClassroomPage.jsx';
import { MaterialAdaptations } from './features/MaterialAdaptations.jsx';
import { ReadAloud, speechSupported } from './components/ReadAloud.jsx';
import { ReadingGuide } from './components/ReadingGuide.jsx';
import { Modal } from './components/Modal.jsx';
import { Preferences } from './components/Preferences.jsx';
import { MaterialCard } from './components/MaterialCard.jsx';
import { Registro } from './features/auth/Registro.jsx';
import { IniciarSesion } from './features/auth/IniciarSesion.jsx';
import { materials } from './data/materials.js';
import { DEFAULTS, readSaved, initialPrefs, preferenciasPorPerfil } from './preferences.js';
import { PAGE_HASH, useNavigation } from './hooks/useNavigation.js';
import { supabase } from './api/supabase.js';

const PAGE_COPY = {
  ia: { title: 'Cómo usamos la IA' },
  accessibility: { title: 'Declaración de accesibilidad' },
  home: {
    title: 'Tu forma de aprender importa.',
    intro: 'Explora, descubre y aprende a tu ritmo. Este espacio se adapta a ti.',
  },
  library: {
    title: 'Un mundo por descubrir.',
    intro: 'Explora la biblioteca de ejemplo y encuentra lo que te interesa.',
  },
  saved: {
    title: 'Tus próximos descubrimientos.',
    intro: 'Reúne en un solo lugar los materiales que te interesan.',
  },
  tools: {
    title: 'Herramientas de IA para el aula.',
    intro: 'Genera subtítulos, resúmenes y apoyos visuales, revísalos y publícalos.',
  },
  classroom: {
    title: 'La clase, a tu manera.',
    intro: 'Consulta la transcripción y los apoyos que el docente ya revisó.',
  },
  register: {
    title: 'Crear tu cuenta en IncluAula.',
    intro: 'Personaliza tu experiencia de aprendizaje según tus necesidades de accesibilidad.',
  },
  login: {
    title: 'Iniciar sesión.',
    intro: 'Accede con tu cuenta para cargar tu perfil y tus ajustes de accesibilidad.',
  },
};
const SIGNED_OUT_PAGES = ['home', 'register', 'login'];
const PUBLIC_PAGES = [...SIGNED_OUT_PAGES, 'ia', 'accessibility'];

export default function App() {
  const [prefs, setPrefs] = useState(initialPrefs);
  const [saved, setSaved] = useState(() => {
    const value = readSaved('incluaula.saved.v1', []);
    return Array.isArray(value) ? value.filter((id) => materials.some((m) => m.id === id)) : [];
  });
  const [user, setUser] = useState(() => {
    if (supabase) return null;
    const saved = readSaved('incluaula.auth_session', null);
    return saved?.user ?? null;
  });
  const [authReady, setAuthReady] = useState(!supabase);
  const mainRef = useRef(null);
  const { page: routePage, navigate } = useNavigation(mainRef);
  const page = !authReady
    ? 'home'
    : !user && !PUBLIC_PAGES.includes(routePage)
      ? 'home'
      : user && SIGNED_OUT_PAGES.includes(routePage)
        ? 'home'
        : routePage === 'tools' && user?.rol !== 'docente'
          ? 'home'
          : routePage;
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Todos');
  const [notice, setNotice] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const systemReduced = useReducedMotion();
  const reduced = prefs.reducedMotion || systemReduced;

  // Atajo de teclado Alt + A para abrir/cerrar el menú de accesibilidad
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        setModal((prev) => (prev === 'preferences' ? null : 'preferences'));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cargar sesión de Supabase si existe
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return undefined;
    }

    let active = true;
    async function loadSession(session) {
      if (!session?.user) {
        if (active) {
          setUser(null);
          setAuthReady(true);
        }
        return;
      }

      try {
        const { data: perfil, error } = await supabase
          .from('perfiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle();
        if (error) throw error;

        const discapacidades = perfil?.discapacidades || [];
        const hasSavedPreferences =
          perfil?.preferencias && Object.keys(perfil.preferencias).length > 0;
        const profilePreferences = hasSavedPreferences
          ? { ...DEFAULTS, ...perfil.preferencias }
          : preferenciasPorPerfil(discapacidades);
        const userObj = {
          id: session.user.id,
          email: session.user.email,
          nombre: perfil?.nombre || session.user.user_metadata?.nombre || 'Estudiante',
          rol: perfil?.rol || 'estudiante',
          tipo_usuario: perfil?.tipo_usuario || 'con_discapacidad',
          discapacidades,
          preferencias: profilePreferences,
          consentimiento_datos: perfil?.consentimiento_datos || false,
        };

        if (!hasSavedPreferences && perfil?.id) {
          const { error: saveError } = await supabase
            .from('perfiles')
            .update({ preferencias: profilePreferences })
            .eq('id', session.user.id);
          if (saveError)
            setNotice('Aplicamos tus recomendaciones, pero no pudimos guardarlas en tu perfil.');
        }

        if (active) {
          setUser(userObj);
          setPrefs(profilePreferences);
          setAuthReady(true);
        }
      } catch {
        if (active) {
          setUser(null);
          setAuthReady(true);
          setNotice('No pudimos cargar tu perfil. Inicia sesión de nuevo o revisa la conexión.');
        }
      }
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => loadSession(session))
      .catch(() => {
        if (active) setAuthReady(true);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setAuthReady(true);
        localStorage.removeItem('incluaula.auth_session');
      } else if (event === 'SIGNED_IN' && session) {
        window.setTimeout(() => loadSession(session), 0);
      }
    });

    return () => {
      active = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const requestedPage =
      Object.keys(PAGE_HASH).find((route) => PAGE_HASH[route] === window.location.hash) ||
      routePage;
    const requiresRedirect = !user
      ? !PUBLIC_PAGES.includes(requestedPage)
      : SIGNED_OUT_PAGES.includes(requestedPage) ||
        (requestedPage === 'tools' && user.rol !== 'docente');
    if (requiresRedirect) navigate('home');
  }, [authReady, user, routePage, navigate]);

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.style.setProperty('--font-scale', prefs.size / 100);
    document.documentElement.dataset.spacing = String(prefs.spacing);
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
    document.documentElement.dataset.focus = String(prefs.focus);
    const root = document.documentElement.dataset;
    root.saturation = prefs.saturation;
    root.font = prefs.legibleFont ? 'legible' : 'system';
    root.reading = String(prefs.readingMode);
    root.tts = String(prefs.tts);
    root.captions = prefs.captionsLarge ? 'large' : 'normal';
    root.strongFocus = String(prefs.strongFocus);
    root.links = prefs.underlineLinks ? 'underline' : 'default';
    root.cursor = prefs.bigCursor ? 'large' : 'default';
    try {
      localStorage.setItem('incluaula.preferences.v1', JSON.stringify(prefs));
    } catch {
      setStorageFailed(true);
    }
  }, [prefs, reduced]);

  useEffect(() => {
    try {
      localStorage.setItem('incluaula.saved.v1', JSON.stringify(saved));
    } catch {
      setStorageFailed(true);
    }
  }, [saved]);

  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 3500);
      return () => clearTimeout(timer);
    }
  }, [notice]);

  const update = (key, value) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    if (
      supabase &&
      user?.id &&
      !['demo-', 'local-', 'user-'].some((prefix) => user.id.startsWith(prefix))
    ) {
      supabase
        .from('perfiles')
        .update({ preferencias: next })
        .eq('id', user.id)
        .then(({ error }) => {
          if (error) setNotice('El ajuste se aplicó, pero no se pudo guardar en tu perfil.');
        })
        .catch(() => setNotice('El ajuste se aplicó, pero no se pudo guardar en tu perfil.'));
    }
  };

  function restoreProfile() {
    if (user) {
      const recommended = preferenciasPorPerfil(user.discapacidades || []);
      setPrefs(recommended);
      if (
        supabase &&
        user.id &&
        !['demo-', 'local-', 'user-'].some((prefix) => user.id.startsWith(prefix))
      ) {
        supabase
          .from('perfiles')
          .update({ preferencias: recommended })
          .eq('id', user.id)
          .then(({ error }) => {
            if (error) setNotice('Las recomendaciones se aplicaron, pero no se pudieron guardar.');
          })
          .catch(() => setNotice('Las recomendaciones se aplicaron, pero no se pudieron guardar.'));
      }
      setNotice('Se aplicaron las recomendaciones de tu perfil.');
    } else {
      setPrefs({ ...DEFAULTS });
      setNotice('Preferencias estándar restablecidas.');
    }
  }

  function handleAuthSuccess(userObj, userPrefs) {
    setUser(userObj);
    if (userPrefs) {
      setPrefs(userPrefs);
    }
  }

  async function handleLogout() {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    localStorage.removeItem('incluaula.auth_session');
    setUser(null);
    setNotice('Sesión cerrada.');
    navigate('home');
  }

  useEffect(() => {
    setQuery('');
    setFilter('Todos');
  }, [page]);

  function toggleSave(id) {
    const exists = saved.includes(id);
    setSaved((p) => (exists ? p.filter((x) => x !== id) : [...p, id]));
    setNotice(exists ? 'Material eliminado de guardados.' : 'Material añadido a guardados.');
  }

  const visible = materials.filter(
    (m) =>
      (page !== 'saved' || saved.includes(m.id)) &&
      (filter === 'Todos' || m.kind === filter) &&
      `${m.title} ${m.subject}`
        .toLocaleLowerCase('es')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(
          query
            .toLocaleLowerCase('es')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, ''),
        ),
  );

  const openDetails = (m) => {
    setSelected(m);
    setModal('material');
  };

  const nav = [
    { id: 'home', label: 'Mi inicio', icon: Home },
    ...(user
      ? [
          { id: 'library', label: 'Biblioteca', icon: BookOpen },
          { id: 'saved', label: 'Guardados', icon: Bookmark },
        ]
      : []),
    ...(user?.rol === 'docente' ? [{ id: 'tools', label: 'Herramientas IA', icon: Wand2 }] : []),
    ...(user ? [{ id: 'classroom', label: 'Vista de clase', icon: BookOpen }] : []),
    ...(!user
      ? [
          { id: 'register', label: 'Registro', icon: UserPlus },
          { id: 'login', label: 'Iniciar sesión', icon: LogIn },
        ]
      : []),
  ];
  return (
    <MotionConfig
      reducedMotion={reduced ? 'always' : 'never'}
      transition={{ duration: reduced ? 0 : 0.25 }}
    >
      <a className="skip-link" href="#main">
        Saltar al contenido principal
      </a>
      {prefs.readingMode && (
        <div className="reading-bar" role="region" aria-label="Modo lectura activo">
          <p>Modo lectura activo</p>
          <button className="button primary" onClick={() => update('readingMode', false)}>
            <LogOut size={17} /> Salir del modo lectura
          </button>
          <button className="button secondary" onClick={() => setModal('preferences')}>
            <SlidersHorizontal size={17} /> <span className="reading-bar-label">Accesibilidad</span>
          </button>
        </div>
      )}
      <Sidebar nav={nav} page={page} saved={saved} setModal={setModal} user={user} />
      <div className="app-shell">
        <Topbar nav={nav} page={page} setModal={setModal} user={user} onLogout={handleLogout} />
        <MobileNav nav={nav} page={page} setModal={setModal} />
        <main id="main" tabIndex={-1} ref={mainRef}>
          <div className="page-heading">
            <div>
              <p className="eyebrow">
                <span className="small-dot" /> UN ESPACIO PARA TODAS LAS PERSONAS
              </p>
              <h1>{PAGE_COPY[page]?.title || 'IncluAula IA'}</h1>
              {PAGE_COPY[page]?.intro && <p>{PAGE_COPY[page].intro}</p>}
            </div>
            <span className="welcome-mark" aria-hidden="true">
              <Sparkles size={24} />
            </span>
          </div>
          {page === 'register' && (
            <Registro onAuthSuccess={handleAuthSuccess} navigate={navigate} announce={setNotice} />
          )}
          {page === 'login' && (
            <IniciarSesion
              onAuthSuccess={handleAuthSuccess}
              navigate={navigate}
              announce={setNotice}
            />
          )}
          {page === 'home' && (
            <HomeIntro
              prefs={prefs}
              reduced={reduced}
              navigate={navigate}
              update={update}
              setModal={setModal}
              isAuthenticated={Boolean(user)}
            />
          )}
          {page === 'tools' &&
            (user && user.rol !== 'docente' ? (
              <div className="auth-cta-panel">
                <h3>Herramientas de IA para docentes</h3>
                <p>
                  Inicia sesión con una cuenta docente para acceder a las herramientas de
                  inteligencia artificial.
                </p>
                <button className="button primary" onClick={() => navigate('login')}>
                  Iniciar sesión como docente
                </button>
              </div>
            ) : (
              <ToolsPage announce={setNotice} />
            ))}
          {page === 'classroom' && <ClassroomPage defaultPictograms={prefs.pictograms} />}
          {page === 'ia' && <InfoIA />}
          {page === 'accessibility' && <Declaracion />}
          {['home', 'library', 'saved'].includes(page) && (
            <section className="materials-section" aria-labelledby="materials-title">
              <div className="section-heading">
                <div>
                  <div className="section-title-row">
                    <h2 id="materials-title">
                      {page === 'home'
                        ? 'Un poco de inspiración'
                        : page === 'library'
                          ? 'Biblioteca de materiales'
                          : 'Materiales guardados'}
                    </h2>
                    <span className="count-badge">
                      {page === 'home' ? materials.length : visible.length}
                    </span>
                  </div>
                  <p>
                    {page === 'home'
                      ? 'Cada tema es una nueva puerta. ¿Cuál quieres abrir hoy?'
                      : 'Tarjetas de muestra para explorar y personalizar la interfaz.'}
                  </p>
                </div>
                {page === 'home' && (
                  <button className="text-button view-all" onClick={() => navigate('library')}>
                    Ver biblioteca <ArrowRight size={16} />
                  </button>
                )}
              </div>
              {page !== 'home' && (
                <div className="library-controls">
                  <div className="search-block">
                    <label className="search-label" htmlFor="material-search">
                      Buscar materiales por título o asignatura
                    </label>
                    <div className="search-field">
                      <Search size={18} />
                      <input
                        id="material-search"
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Ej.: geometría"
                      />
                    </div>
                  </div>
                  <div className="filter-group" role="group" aria-label="Filtrar por tipo">
                    {['Todos', 'Lectura', 'Video', 'Actividad'].map((f) => (
                      <button
                        key={f}
                        aria-pressed={filter === f}
                        className={filter === f ? 'selected' : ''}
                        onClick={() => setFilter(f)}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {page !== 'home' && (
                <p className="result-count" role="status">
                  {visible.length}{' '}
                  {visible.length === 1 ? 'material encontrado' : 'materiales encontrados'}
                </p>
              )}
              <div className="material-grid">
                {visible.map((m, i) => (
                  <MaterialCard
                    key={m.id}
                    material={m}
                    index={i}
                    reduced={reduced}
                    saved={saved.includes(m.id)}
                    toggleSave={toggleSave}
                    onOpen={openDetails}
                  />
                ))}
              </div>
              {!visible.length && (
                <div className="empty-state">
                  <Bookmark size={32} />
                  <h3>
                    {page === 'saved' && !saved.length
                      ? 'Tu colección empieza aquí'
                      : 'No encontramos ese material'}
                  </h3>
                  <p>
                    {page === 'saved' && !saved.length
                      ? 'Usa el marcador de una tarjeta para guardarla en este espacio.'
                      : 'Prueba con otro tema o cambia los filtros.'}
                  </p>
                  <button
                    className="button primary"
                    onClick={() =>
                      page === 'saved' && !saved.length
                        ? navigate('library')
                        : (setQuery(''), setFilter('Todos'))
                    }
                  >
                    {page === 'saved' && !saved.length ? 'Explorar biblioteca' : 'Limpiar búsqueda'}
                    <ArrowRight size={17} />
                  </button>
                </div>
              )}
              <div className="example-note">
                <FileText size={14} />
                <span>
                  Contenido de ejemplo para explorar la interfaz. Las lecciones se integrarán más
                  adelante.
                </span>
              </div>
            </section>
          )}
          {page === 'home' && (
            <section className="keyboard-banner">
              <span className="keyboard-icon">
                <Keyboard size={25} />
              </span>
              <div>
                <h2>También puedes llegar a todo con tu teclado.</h2>
                <p>
                  Muévete con <kbd>Tab</kbd>, selecciona con <kbd>Enter</kbd> y sigue aprendiendo a
                  tu manera.
                </p>
              </div>
              <button className="text-button" onClick={() => setModal('help')}>
                Ver guía <ArrowRight size={17} />
              </button>
            </section>
          )}
          <footer>
            <span className="footer-brand">
              <BookOpen size={16} /> IncluAula IA
            </span>
            <a href="#/accesibilidad">Declaración de accesibilidad</a>
            <span className="footer-heart">
              <Heart size={13} /> Hecho para incluir
            </span>
          </footer>
        </main>
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {notice}
      </div>
      <AnimatePresence>
        {notice && (
          <m.div
            className="toast"
            aria-hidden="true"
            initial={{ opacity: 0, y: reduced ? 0 : 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <Check size={17} />
            {notice}
          </m.div>
        )}
      </AnimatePresence>
      {prefs.tts && <ReadAloud rate={prefs.ttsRate} />}
      {prefs.readingGuide && <ReadingGuide />}
      {storageFailed && (
        <div className="storage-warning" role="status">
          El navegador no permite guardar preferencias. Se aplicarán durante esta visita.
        </div>
      )}
      {modal === 'preferences' && (
        <Preferences
          prefs={prefs}
          update={update}
          systemReduced={systemReduced}
          speechSupported={speechSupported()}
          user={user}
          restoreProfile={restoreProfile}
          reset={() => {
            setPrefs({ ...DEFAULTS });
            setNotice('Preferencias restablecidas.');
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'help' && (
        <Modal
          title="Un teclado, todas las posibilidades"
          subtitle="Usa los controles a tu ritmo, sin necesidad de un ratón."
          onClose={() => setModal(null)}
        >
          <div className="help-content">
            {[
              ['Tab', 'Ir al siguiente enlace o control'],
              ['Shift + Tab', 'Volver al control anterior'],
              ['Enter', 'Activar enlaces y botones'],
              ['Espacio', 'Activar botones e interruptores'],
              ['← / → / ↑ / ↓', 'Cambiar opciones dentro de un grupo'],
              ['Esc', 'Cerrar este panel y volver al control anterior'],
            ].map(([key, text]) => (
              <div className="key-row" key={key}>
                <kbd>{key}</kbd>
                <span>{text}</span>
              </div>
            ))}
            <div className="help-note">
              <Accessibility size={22} />
              <p>
                Al empezar a navegar, encontrarás «Saltar al contenido principal». El borde de
                enfoque te indica dónde estás.
              </p>
            </div>
            <button className="button primary" onClick={() => setModal(null)}>
              Entendido <Check size={17} />
            </button>
          </div>
        </Modal>
      )}
      {modal === 'material' && selected && (
        <Modal title={selected.title} subtitle={selected.subject} onClose={() => setModal(null)}>
          <div className="material-detail">
            <span className="sample-badge">Material de ejemplo</span>
            <p>{selected.description}</p>
            <div className="detail-tags">
              {selected.tags.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            <MaterialAdaptations materialId={selected.id} defaultPictograms={prefs.pictograms} />
            <div className="help-note">
              <BookOpen size={22} />
              <p>
                Las adaptaciones aparecen aquí cuando el docente las aprueba en «Herramientas IA».
                El contenido completo de la lección todavía no está disponible.
              </p>
            </div>
            <button
              className="button primary"
              aria-pressed={saved.includes(selected.id)}
              onClick={() => toggleSave(selected.id)}
            >
              <Bookmark size={18} />
              Guardar material
            </button>
          </div>
        </Modal>
      )}
    </MotionConfig>
  );
}
