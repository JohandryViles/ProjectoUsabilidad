import { InfoIA } from './features/InfoIA.jsx';
import { Declaracion } from './features/Declaracion.jsx';
import { HomeIntro, KeyboardNote } from './components/HomeIntro.jsx';
import { Sidebar, Topbar, MobileNav } from './components/Layout.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m, MotionConfig, useReducedMotion } from 'framer-motion';
import {
  Accessibility,
  ArrowRight,
  Bookmark,
  CalendarClock,
  Check,
  ClipboardPlus,
  FilePlus2,
  GraduationCap,
  Home,
  Library,
  LogOut,
  Presentation,
  Search,
  SlidersHorizontal,
} from './components/icons.jsx';
import { ToolsPage } from './features/ToolsPage.jsx';
import { ClassroomPage } from './features/ClassroomPage.jsx';
import { MaterialPage } from './features/MaterialPage.jsx';
import { ReadAloud, speechSupported } from './components/ReadAloud.jsx';
import { ReadingGuide } from './components/ReadingGuide.jsx';
import { Modal } from './components/Modal.jsx';
import { Preferences } from './components/Preferences.jsx';
import { MaterialCard } from './components/MaterialCard.jsx';
import { MATERIAL_KINDS } from './data/materials.js';
import { Registro } from './features/auth/Registro.jsx';
import { IniciarSesion } from './features/auth/IniciarSesion.jsx';
import { DEFAULTS, readSaved, initialPrefs, preferenciasPorPerfil } from './preferences.js';
import { PAGE_HASH, routeFromHash, TEACHER_PAGES, useNavigation } from './hooks/useNavigation.js';
import {
  AgendaPage,
  GradebookPage,
  GradePage,
  NewTaskPage,
  SubjectPage,
  SubjectsPage,
  SubmissionsPage,
  TaskPage,
} from './features/course/index.jsx';
import { useMaterials } from './hooks/useMaterials.js';
import { supabase } from './api/supabase.js';
import { courseApi } from './api/course.js';
import { createDemoCourse, resetCourseDemo } from './api/course-demo.js';
import { CourseContext, DemoModeContext } from './features/course/shared.jsx';

const PAGE_COPY = {
  ia: { title: 'Cómo usamos la IA' },
  accessibility: { title: 'Declaración de accesibilidad' },
  home: {
    title: 'Clases que se adaptan a cada estudiante',
    intro:
      'IncluAula reúne materias, materiales, tareas y calificaciones en un solo lugar. La IA prepara los apoyos de accesibilidad y propone notas; el docente siempre revisa antes de publicar.',
  },
  library: {
    title: 'Biblioteca',
    intro: 'Los materiales que han publicado tus docentes. Busca por título o asignatura.',
  },
  saved: {
    title: 'Guardados',
    intro: 'Los materiales que marcaste para volver a ellos.',
  },
  tools: {
    title: 'Preparar material',
    intro: 'Sube un material, pide a la IA sus apoyos y publícalos cuando los hayas revisado.',
  },
  classroom: {
    title: 'Clase',
    intro: 'El material, la transcripción aprobada y los apoyos de cada clase.',
  },
  register: {
    title: 'Crear una cuenta',
    intro: 'Tus ajustes de accesibilidad se guardan en tu perfil.',
  },
  login: {
    title: 'Iniciar sesión',
    intro: 'Entra para cargar tu perfil y tus ajustes de accesibilidad.',
  },
  subjects: {
    title: 'Materias',
    intro: 'Tus materias con sus materiales, tareas y calificaciones.',
  },
  agenda: {
    title: 'Pendientes',
    intro: 'Las tareas que tienes que entregar, ordenadas por fecha.',
  },
  newTask: {
    title: 'Nueva tarea',
    intro:
      'Escribe las instrucciones, elige la fecha de entrega y cómo se califica. Al publicarla, los estudiantes la ven en «Pendientes» y pueden entregarla.',
  },
};
const SIGNED_OUT_PAGES = ['home', 'register', 'login'];
const PUBLIC_PAGES = [...SIGNED_OUT_PAGES, 'ia', 'accessibility'];
const LIST_PAGES = ['home', 'library', 'saved', 'classroom', 'tools'];

const firstName = (name) => (name || '').trim().split(/\s+/)[0] || '';
const normalize = (text) =>
  text
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export default function App() {
  const [prefs, setPrefs] = useState(initialPrefs);
  const [saved, setSaved] = useState(() => {
    const value = readSaved('incluaula.saved.v1', []);
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  });
  const [user, setUser] = useState(() => {
    if (supabase) return null;
    const saved = readSaved('incluaula.auth_session', null);
    return saved?.user ?? null;
  });
  const [authReady, setAuthReady] = useState(!supabase);
  const mainRef = useRef(null);
  const { page: routePage, param: routeParam, view: routeView, navigate } = useNavigation(mainRef);
  const {
    materials,
    status: materialsStatus,
    reload: reloadMaterials,
    upsert: upsertMaterial,
    remove: removeMaterial,
  } = useMaterials();
  const isTeacher = user?.rol === 'docente';
  // Modo «Datos de ejemplo» de las tareas: misma interfaz que la API, datos locales.
  const [courseDemo, setCourseDemo] = useState(() =>
    Boolean(readSaved('incluaula.course-demo-on.v1', false)),
  );
  const [demoVersion, setDemoVersion] = useState(0);
  const course = useMemo(
    () => (courseDemo ? createDemoCourse({ teacher: isTeacher, version: demoVersion }) : courseApi),
    [courseDemo, isTeacher, demoVersion],
  );
  const demoMode = useMemo(
    () => ({
      enabled: courseDemo,
      setEnabled: (value) => {
        setCourseDemo(value);
        try {
          localStorage.setItem('incluaula.course-demo-on.v1', JSON.stringify(value));
        } catch {
          // Sin almacenamiento, el modo dura lo que dure la visita.
        }
      },
      reset: () => {
        resetCourseDemo();
        setDemoVersion((v) => v + 1);
      },
    }),
    [courseDemo],
  );
  const page = !authReady
    ? 'home'
    : !user && !PUBLIC_PAGES.includes(routePage)
      ? 'home'
      : user && SIGNED_OUT_PAGES.includes(routePage)
        ? 'home'
        : TEACHER_PAGES.includes(routePage) && user?.rol !== 'docente'
          ? 'home'
          : routePage;
  const [modal, setModal] = useState(null);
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
    const requestedPage = routeFromHash(window.location.hash).page || routePage;
    const requiresRedirect = !user
      ? !PUBLIC_PAGES.includes(requestedPage)
      : SIGNED_OUT_PAGES.includes(requestedPage) ||
        (TEACHER_PAGES.includes(requestedPage) && user.rol !== 'docente');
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

  // La biblioteca se vuelve a pedir al entrar en cada vista que la usa, para ver
  // al momento lo que otro docente acaba de publicar.
  const signedIn = Boolean(user);
  useEffect(() => {
    if (signedIn && LIST_PAGES.includes(page)) reloadMaterials();
  }, [page, signedIn, reloadMaterials]);

  function toggleSave(id) {
    const exists = saved.includes(id);
    setSaved((p) => (exists ? p.filter((x) => x !== id) : [...p, id]));
    setNotice(exists ? 'Material eliminado de guardados.' : 'Material añadido a guardados.');
  }

  const visible = materials.filter(
    (m) =>
      (page !== 'saved' || saved.includes(m.id)) &&
      (filter === 'Todos' || m.kind === filter) &&
      normalize(`${m.title} ${m.subject}`).includes(normalize(query)),
  );
  const listed = page === 'home' ? materials.slice(0, 4) : visible;
  const showList = ['library', 'saved'].includes(page) || (page === 'home' && user);

  const heading =
    page === 'home' && user
      ? {
          title: `Hola, ${firstName(user.nombre)}`.trim().replace(/,$/, ''),
          intro: isTeacher
            ? 'Sube un material, crea una tarea o prepara los apoyos de uno que ya publicaste.'
            : 'Estos son los materiales más recientes de tus clases.',
        }
      : PAGE_COPY[page];

  const nav = [
    { id: 'home', label: 'Inicio', icon: Home },
    ...(user
      ? [
          { id: 'subjects', label: 'Materias', icon: GraduationCap },
          ...(isTeacher ? [] : [{ id: 'agenda', label: 'Pendientes', icon: CalendarClock }]),
          { id: 'library', label: 'Biblioteca', icon: Library },
          { id: 'classroom', label: 'Clase', icon: Presentation },
          { id: 'saved', label: 'Guardados', icon: Bookmark },
        ]
      : []),
    ...(isTeacher
      ? [
          { id: 'tools', label: 'Preparar material', icon: FilePlus2 },
          { id: 'newTask', label: 'Nueva tarea', icon: ClipboardPlus },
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
      {/* Sin sesión no hay menú lateral: se entra desde «Iniciar sesión», arriba a la derecha. */}
      {user && <Sidebar nav={nav} page={page} saved={saved} setModal={setModal} />}
      <div className={`app-shell ${user ? '' : 'no-sidebar'}`}>
        <Topbar setModal={setModal} user={user} onLogout={handleLogout} page={page} />
        {user && <MobileNav nav={nav} page={page} setModal={setModal} />}
        <main id="main" tabIndex={-1} ref={mainRef}>
          {/* Sin sesión, el inicio dibuja su propia portada (HomeIntro) con este mismo título. */}
          {!['material', 'register', 'login'].includes(page) &&
            !(page === 'home' && !user) &&
            heading && (
              <div className="page-heading">
                <div>
                  <h1>{heading.title}</h1>
                  {heading.intro && <p>{heading.intro}</p>}
                </div>
                {page === 'library' && isTeacher && (
                  <a className="button primary" href={PAGE_HASH.tools}>
                    <FilePlus2 size={18} /> Subir material
                  </a>
                )}
              </div>
            )}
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
              navigate={navigate}
              update={update}
              setModal={setModal}
              user={user}
              heading={PAGE_COPY.home}
            />
          )}
          {page === 'tools' && (
            <ToolsPage
              key={routeParam ?? 'nuevo'}
              announce={setNotice}
              materials={materials}
              initialMaterialId={routeParam}
              onMaterialSaved={upsertMaterial}
            />
          )}
          {page === 'newTask' && (
            <NewTaskPage
              key={routeParam ?? 'nueva'}
              materiaId={routeParam}
              materials={materials}
              announce={setNotice}
              onMaterialSaved={upsertMaterial}
            />
          )}
          {page === 'material' && (
            <MaterialPage
              key={`${routeParam}-${routeView ?? 'auto'}`}
              materialId={routeParam}
              initialView={routeView}
              isTeacher={isTeacher}
              defaultPictograms={prefs.pictograms}
              announce={setNotice}
              onSaved={upsertMaterial}
              onDeleted={(material) => {
                removeMaterial(material.id);
                setSaved((list) => list.filter((id) => id !== material.id));
                setNotice(`«${material.title}» eliminado de la biblioteca.`);
                navigate('library');
              }}
            />
          )}
          {page === 'classroom' && (
            <ClassroomPage materials={materials} defaultPictograms={prefs.pictograms} />
          )}
          <CourseContext.Provider value={course}>
            <DemoModeContext.Provider value={demoMode}>
              {page === 'subjects' && <SubjectsPage user={user} announce={setNotice} />}
              {page === 'subject' && (
                <SubjectPage key={routeParam} materiaId={routeParam} user={user} />
              )}
              {page === 'task' && (
                <TaskPage
                  key={routeParam}
                  materialId={routeParam}
                  user={user}
                  defaultPictograms={prefs.pictograms}
                  announce={setNotice}
                />
              )}
              {page === 'submissions' && (
                <SubmissionsPage key={routeParam} materialId={routeParam} announce={setNotice} />
              )}
              {page === 'grade' && (
                <GradePage
                  key={routeParam}
                  entregaId={routeParam}
                  user={user}
                  announce={setNotice}
                />
              )}
              {page === 'gradebook' && <GradebookPage key={routeParam} materiaId={routeParam} />}
              {page === 'agenda' && <AgendaPage user={user} announce={setNotice} />}
            </DemoModeContext.Provider>
          </CourseContext.Provider>
          {page === 'ia' && <InfoIA />}
          {page === 'accessibility' && <Declaracion />}
          {showList && (
            <section
              className="materials-section"
              aria-labelledby={page === 'home' ? 'materials-title' : undefined}
              aria-label={page === 'home' ? undefined : 'Materiales'}
            >
              {page === 'home' && (
                <div className="section-heading">
                  <h2 id="materials-title">Recientes</h2>
                  <a className="text-button" href={PAGE_HASH.library}>
                    Ver la biblioteca <ArrowRight size={16} />
                  </a>
                </div>
              )}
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
                    {['Todos', ...MATERIAL_KINDS].map((f) => (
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
              {listed.length > 0 && (
                <div className="material-grid">
                  {listed.map((material) => (
                    <MaterialCard
                      key={material.id}
                      material={material}
                      saved={saved.includes(material.id)}
                      toggleSave={toggleSave}
                    />
                  ))}
                </div>
              )}
              {!listed.length && (
                <div className="empty-state">
                  <h3>
                    {page === 'saved' && !saved.length
                      ? 'Todavía no guardaste ningún material'
                      : 'Ningún material coincide con la búsqueda'}
                  </h3>
                  <p>
                    {page === 'saved' && !saved.length
                      ? 'Pulsa el marcador de una tarjeta para tenerla aquí.'
                      : 'Prueba con otra palabra o quita el filtro.'}
                  </p>
                  <button
                    className="button primary"
                    onClick={() =>
                      page === 'saved' && !saved.length
                        ? navigate('library')
                        : (setQuery(''), setFilter('Todos'))
                    }
                  >
                    {page === 'saved' && !saved.length ? 'Ir a la biblioteca' : 'Limpiar búsqueda'}
                  </button>
                </div>
              )}
              {materialsStatus === 'offline' && (
                <p className="example-note">
                  Sin conexión con el servidor: se muestran los materiales de ejemplo.
                </p>
              )}
            </section>
          )}
          {page === 'home' && <KeyboardNote setModal={setModal} />}
          <footer className="site-footer">
            <span className="footer-brand">IncluAula IA</span>
            <nav className="footer-links" aria-label="Información">
              <a href={PAGE_HASH.ia}>Cómo usamos la IA</a>
              <a href={PAGE_HASH.accessibility}>Declaración de accesibilidad</a>
            </nav>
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
          title="Atajos de teclado"
          subtitle="Todo IncluAula se puede usar sin ratón."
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
    </MotionConfig>
  );
}
