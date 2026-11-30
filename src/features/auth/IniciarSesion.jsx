import { useState, useRef } from 'react';
import { supabase } from '../../api/supabase.js';
import { DEMO_ACCOUNTS } from './demoAccounts.js';
import { preferenciasPorPerfil } from '../../preferences.js';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LogIn,
  Sparkles,
  UserPlus,
} from '../../components/icons.jsx';

export function IniciarSesion({ onAuthSuccess, navigate, announce }) {
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const correoRef = useRef(null);
  const passwordRef = useRef(null);

  function validate() {
    const errs = {};
    if (!correo.trim()) {
      errs.correo = 'Ingresa tu correo electrónico.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) {
      errs.correo = 'El correo electrónico no es válido.';
    }
    if (!password) {
      errs.password = 'Ingresa tu contraseña.';
    }
    setErrors(errs);

    if (Object.keys(errs).length > 0) {
      if (errs.correo) correoRef.current?.focus();
      else if (errs.password) passwordRef.current?.focus();
      return false;
    }
    return true;
  }

  async function handleLogin(e) {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setAuthError('');

    try {
      // 1. Verificar si coincide con una de las cuentas demo o usuarios simulados
      const cleanEmail = correo.trim().toLowerCase();
      const demoAccount = DEMO_ACCOUNTS.find((acc) => acc.email.toLowerCase() === cleanEmail);
      const simulatedUsers = JSON.parse(localStorage.getItem('incluaula.simulated_users') || '[]');
      const simulatedMatch = simulatedUsers.find((u) => u.email.toLowerCase() === cleanEmail);

      if (!supabase && demoAccount) {
        loginDemoAccount(demoAccount);
        return;
      }

      if (!supabase && simulatedMatch) {
        loginSimulatedUser(simulatedMatch);
        return;
      }

      // 2. Intentar autenticación con Supabase
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) throw error;

        // Cargar perfil desde la tabla perfiles
        const { data: perfil, error: profileError } = await supabase
          .from('perfiles')
          .select('*')
          .eq('id', data.user.id)
          .maybeSingle();
        if (profileError) throw profileError;

        const discapacidades = perfil?.discapacidades || [];
        const hasSavedPreferences =
          perfil?.preferencias && Object.keys(perfil.preferencias).length > 0;
        const profilePreferences = hasSavedPreferences
          ? { ...preferenciasPorPerfil([]), ...perfil.preferencias }
          : preferenciasPorPerfil(discapacidades);
        if (!hasSavedPreferences && perfil?.id) {
          const { error: saveError } = await supabase
            .from('perfiles')
            .update({ preferencias: profilePreferences })
            .eq('id', data.user.id);
          if (saveError) {
            announce?.(
              'Sesión iniciada, pero no pudimos guardar las recomendaciones en el perfil.',
            );
          }
        }

        const userObj = {
          id: data.user.id,
          email: data.user.email,
          nombre: perfil?.nombre || data.user.user_metadata?.nombre || cleanEmail.split('@')[0],
          rol: perfil?.rol || 'estudiante',
          tipo_usuario: perfil?.tipo_usuario || 'con_discapacidad',
          discapacidades,
          preferencias: profilePreferences,
          consentimiento_datos: perfil?.consentimiento_datos || false,
        };

        announce?.(`¡Bienvenido/a de nuevo, ${userObj.nombre}!`);
        onAuthSuccess?.(userObj, userObj.preferencias);
        navigate(userObj.rol === 'docente' ? 'tools' : 'home');
      } else {
        throw new Error('No hay conexión con el servicio de autenticación.');
      }
    } catch (err) {
      setAuthError(
        err.message?.includes('Invalid login credentials')
          ? 'Correo o contraseña incorrectos.'
          : err.message || 'Error al iniciar sesión.',
      );
    } finally {
      setLoading(false);
    }
  }

  function loginDemoAccount(account) {
    const userObj = {
      id: account.id,
      email: account.email,
      nombre: account.nombre,
      rol: account.rol,
      tipo_usuario: account.tipo_usuario,
      discapacidades: account.discapacidades,
      preferencias: account.preferencias,
      consentimiento_datos: account.consentimiento_datos,
    };

    localStorage.setItem(
      'incluaula.auth_session',
      JSON.stringify({ user: userObj, session: null }),
    );

    announce?.(
      `Sesión iniciada como ${account.nombre} (${account.label}). La interfaz se ha adaptado.`,
    );
    onAuthSuccess?.(userObj, account.preferencias);
    navigate(account.rol === 'docente' ? 'tools' : 'home');
  }

  function loginSimulatedUser(userObj) {
    localStorage.setItem(
      'incluaula.auth_session',
      JSON.stringify({ user: userObj, session: null }),
    );

    announce?.(`Sesión iniciada como ${userObj.nombre}.`);
    onAuthSuccess?.(userObj, userObj.preferencias);
    navigate(userObj.rol === 'docente' ? 'tools' : 'home');
  }

  return (
    <section className="auth-container" aria-labelledby="login-title">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-icon-badge">
            <LogIn size={24} />
          </div>
          <h2 id="login-title">Iniciar sesión</h2>
          <p>Ingresa a tu cuenta para cargar tu perfil de accesibilidad y tus materiales.</p>
        </div>

        {authError && (
          <div className="auth-alert error" role="alert">
            {authError}
          </div>
        )}

        <form onSubmit={handleLogin} noValidate className="auth-form">
          <div className="field">
            <label htmlFor="login-correo">Correo electrónico</label>
            <input
              id="login-correo"
              ref={correoRef}
              type="email"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              aria-describedby={errors.correo ? 'error-login-correo' : undefined}
              aria-invalid={errors.correo ? 'true' : undefined}
              placeholder="ejemplo@correo.com"
              required
            />
            {errors.correo && (
              <span id="error-login-correo" className="field-error" role="alert">
                {errors.correo}
              </span>
            )}
          </div>

          <div className="field">
            <label htmlFor="login-password">Contraseña</label>
            <div className="password-input-wrapper">
              <input
                id="login-password"
                ref={passwordRef}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={errors.password ? 'error-login-password' : undefined}
                aria-invalid={errors.password ? 'true' : undefined}
                placeholder="Tu contraseña"
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                <span>{showPassword ? 'Ocultar' : 'Mostrar'}</span>
              </button>
            </div>
            {errors.password && (
              <span id="error-login-password" className="field-error" role="alert">
                {errors.password}
              </span>
            )}
          </div>

          <div className="form-actions">
            <button type="submit" className="button primary full-width" disabled={loading}>
              {loading ? 'Iniciando sesión…' : 'Iniciar sesión'} <ArrowRight size={18} />
            </button>
          </div>

          <p className="auth-footer-text">
            ¿No tienes cuenta?{' '}
            <button type="button" className="text-link" onClick={() => navigate('register')}>
              Regístrate aquí
            </button>
          </p>
        </form>

        {!supabase && (
          <div className="demo-accounts-section">
            <div className="demo-heading">
              <Sparkles size={16} />
              <h3>O entra con una de las 5 cuentas de prueba:</h3>
            </div>
            <p className="demo-subtext">
              Al pulsar cualquiera de ellas, la interfaz se adapta de inmediato a las
              recomendaciones de ese perfil:
            </p>
            <div
              className="demo-grid"
              role="group"
              aria-label="Cuentas de demostración de accesibilidad"
            >
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className="demo-account-btn"
                  onClick={() => loginDemoAccount(acc)}
                >
                  <div className="demo-btn-main">
                    <strong>{acc.nombre}</strong>
                    <span className="demo-role-badge">{acc.shortLabel}</span>
                  </div>
                  <span className="demo-desc">{acc.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
