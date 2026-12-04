import { CircleHelp, LogOut, SlidersHorizontal } from './icons.jsx';
import { PAGE_HASH } from '../hooks/useNavigation.js';

/** Marca de IncluAula: una «i» sobre el color principal. Decorativa. */
function BrandMark({ size = 28 }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="24" height="24" rx="6" fill="currentColor" />
      <circle cx="12" cy="6.8" r="1.9" className="brand-mark-ink" />
      <rect x="10.3" y="10" width="3.4" height="8.6" rx="1.4" className="brand-mark-ink" />
    </svg>
  );
}

export function Sidebar({ nav, page, saved, setModal }) {
  return (
    <aside className="sidebar" aria-label="Barra lateral">
      <a className="brand" href={PAGE_HASH.home} aria-label="IncluAula IA, inicio">
        <BrandMark />
        <span>
          IncluAula <span className="brand-ai">IA</span>
        </span>
      </a>
      <nav aria-label="Navegación principal">
        <ul className="nav-list">
          {nav.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <a
                href={PAGE_HASH[id]}
                className={`nav-item ${page === id ? 'active' : ''}`}
                aria-current={page === id ? 'page' : undefined}
              >
                <Icon size={20} />
                <span>{label}</span>
                {id === 'saved' && saved.length > 0 && (
                  <span className="nav-count">{saved.length}</span>
                )}
              </a>
            </li>
          ))}
        </ul>
        <ul className="nav-list nav-secondary">
          <li>
            <button className="nav-item" onClick={() => setModal('preferences')}>
              <SlidersHorizontal size={20} />
              <span>Preferencias</span>
            </button>
          </li>
          <li>
            <button className="nav-item" onClick={() => setModal('help')}>
              <CircleHelp size={20} />
              <span>Ayuda y teclado</span>
            </button>
          </li>
        </ul>
      </nav>
    </aside>
  );
}

export function Topbar({ setModal, user, onLogout, page }) {
  return (
    <header className="topbar">
      <a className="mobile-brand" href={PAGE_HASH.home} aria-label="IncluAula IA, inicio">
        <BrandMark size={24} /> <span className="mobile-brand-text">IncluAula IA</span>
      </a>
      <div className="topbar-actions">
        {user ? (
          <div className="user-header-info">
            <span className="user-display-name">
              {user.nombre || user.email}
              <span className="user-role">{user.rol === 'docente' ? 'Docente' : 'Estudiante'}</span>
            </span>
            <button
              type="button"
              className="button secondary logout-button"
              onClick={onLogout}
              aria-label="Cerrar sesión"
            >
              <LogOut size={16} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        ) : (
          page !== 'login' && (
            <a href={PAGE_HASH.login} className="button primary header-login-link">
              Iniciar sesión
            </a>
          )
        )}
        <button
          className="preferences-trigger"
          onClick={() => setModal('preferences')}
          aria-keyshortcuts="Alt+A"
          aria-describedby="accessibility-shortcut-help"
        >
          <SlidersHorizontal size={17} />
          <span>Accesibilidad</span>
          <span className="shortcut-badge">Alt+A</span>
          <span id="accessibility-shortcut-help" className="sr-only">
            Atajo de teclado: Alt+A.
          </span>
        </button>
      </div>
    </header>
  );
}

export function MobileNav({ nav, page, setModal }) {
  return (
    <nav className="mobile-nav" aria-label="Navegación móvil">
      {nav.map(({ id, label, icon: Icon }) => (
        <a key={id} href={PAGE_HASH[id]} aria-current={page === id ? 'page' : undefined}>
          <Icon size={18} />
          {label}
        </a>
      ))}
      <button onClick={() => setModal('help')}>
        <CircleHelp size={18} />
        Ayuda
      </button>
    </nav>
  );
}
