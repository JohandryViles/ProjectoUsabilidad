import { useEffect, useState, useRef } from 'react';
import { supabase } from '../../api/supabase.js';
import { preferenciasPorPerfil } from '../../preferences.js';
import { ArrowLeft } from '../../components/icons.jsx';
import { ErrorMessage } from '../common.jsx';
import { PasswordInput } from './IniciarSesion.jsx';

const NECESIDADES = [
  ['visual', 'Visual', 'Alto contraste, texto grande y lectura en voz alta.'],
  ['auditiva', 'Auditiva', 'Subtítulos grandes.'],
  ['cognitiva', 'Cognitiva o del neurodesarrollo', 'Pictogramas, modo lectura y letra legible.'],
  ['motriz', 'Motriz', 'Foco más visible y cursor grande.'],
];

export function Registro({ onAuthSuccess, navigate, announce }) {
  const [step, setStep] = useState(1);

  // Paso 1
  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [tipoUsuario, setTipoUsuario] = useState('con_discapacidad');

  // Paso 2
  const [discapacidades, setDiscapacidades] = useState([]);
  const [prefieroNoDecir, setPrefieroNoDecir] = useState(false);
  const [consentimiento, setConsentimiento] = useState(false);

  // Estados de validación y envío
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formNotice, setFormNotice] = useState('');
  const [registrationPending, setRegistrationPending] = useState(false);

  // Referencias para foco en el primer error
  const nombreRef = useRef(null);
  const correoRef = useRef(null);
  const passwordRef = useRef(null);
  const consentimientoRef = useRef(null);
  const stepHeadingRef = useRef(null);
  const isTeacher = tipoUsuario === 'profesional';
  const totalSteps = isTeacher ? 1 : 2;

  // Al cambiar de paso, el foco va al título del paso (WCAG 2.4.3).
  const stepChanged = useRef(false);
  useEffect(() => {
    if (stepChanged.current) stepHeadingRef.current?.focus();
    stepChanged.current = true;
  }, [step]);

  function validateStep1() {
    const errs = {};
    if (!nombre.trim()) {
      errs.nombre = 'Ingresa tu nombre y apellido.';
    }
    if (!correo.trim()) {
      errs.correo = 'Ingresa tu correo electrónico.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) {
      errs.correo =
        'El correo electrónico no tiene un formato válido (ejemplo: usuario@correo.com).';
    }
    if (!password) {
      errs.password = 'Ingresa una contraseña.';
    } else if (password.length < 6) {
      errs.password = 'La contraseña debe tener al menos 6 caracteres.';
    }
    setErrors(errs);

    if (Object.keys(errs).length > 0) {
      if (errs.nombre) nombreRef.current?.focus();
      else if (errs.correo) correoRef.current?.focus();
      else if (errs.password) passwordRef.current?.focus();
      return false;
    }
    return true;
  }

  function handleNextStep(e) {
    e.preventDefault();
    if (!validateStep1()) return;
    setErrors({});
    // La cuenta docente no tiene paso 2: se crea directamente.
    if (isTeacher) handleSubmit(e);
    else setStep(2);
  }

  function handleDiscapacidadChange(tipo) {
    setPrefieroNoDecir(false);
    setDiscapacidades((prev) =>
      prev.includes(tipo) ? prev.filter((d) => d !== tipo) : [...prev, tipo],
    );
  }

  function handlePrefieroNoDecirChange() {
    if (!prefieroNoDecir) {
      setPrefieroNoDecir(true);
      setDiscapacidades([]);
    } else {
      setPrefieroNoDecir(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errs = {};
    if (tipoUsuario !== 'profesional' && !consentimiento) {
      errs.consentimiento = 'Debes aceptar el consentimiento de datos para continuar.';
    }
    setErrors(errs);

    if (Object.keys(errs).length > 0) {
      consentimientoRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setFormError('');
    setFormNotice('');

    const finalDiscapacidades = prefieroNoDecir ? [] : discapacidades;
    const computedPrefs = preferenciasPorPerfil(
      tipoUsuario === 'profesional' ? [] : finalDiscapacidades,
    );
    // El formulario ofrece registro directo como profesional/docente.
    const rol = tipoUsuario === 'profesional' ? 'docente' : 'estudiante';
    let accountCreated = false;

    try {
      let authUser = null;
      let authSession = null;

      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: correo.trim(),
          password,
          options: {
            data: {
              nombre: nombre.trim(),
              tipo_usuario: tipoUsuario,
              discapacidades: finalDiscapacidades,
              consentimiento_datos: consentimiento,
            },
          },
        });

        if (error) {
          // Si falla Supabase (por ejemplo sin red o error del servicio), se crea sesión local
          throw error;
        }

        authUser = data.user;
        authSession = data.session;
        accountCreated = Boolean(authUser);

        if (!authSession) {
          setRegistrationPending(true);
          setFormNotice(
            'Tu cuenta fue creada. Revisa tu correo para confirmar la dirección y después inicia sesión.',
          );
          announce?.('Cuenta creada. Revisa tu correo para confirmar el registro.');
          return;
        }

        // Intentar actualizar preferencias en la tabla perfiles
        if (authUser) {
          const { data: perfil, error: profileError } = await supabase
            .from('perfiles')
            .update({ preferencias: computedPrefs })
            .eq('id', authUser.id)
            .select('*')
            .maybeSingle();
          if (profileError) throw profileError;
          authUser.profile = perfil;
        }
      }

      // Si no hay Supabase o después del registro exitoso
      const userObj = {
        id: authUser?.id || `user-${Date.now()}`,
        email: correo.trim(),
        nombre: nombre.trim(),
        rol: authUser?.profile?.rol || rol,
        tipo_usuario: tipoUsuario,
        discapacidades: finalDiscapacidades,
        preferencias: computedPrefs,
        consentimiento_datos: consentimiento,
      };

      if (supabase) {
        localStorage.removeItem('incluaula.auth_session');
      } else {
        const storedUsers = JSON.parse(localStorage.getItem('incluaula.simulated_users') || '[]');
        if (
          storedUsers.some(
            (storedUser) => storedUser.email.toLowerCase() === userObj.email.toLowerCase(),
          )
        ) {
          throw new Error('Ya existe una cuenta de prueba con ese correo. Inicia sesión.');
        }
        storedUsers.push(userObj);
        localStorage.setItem('incluaula.simulated_users', JSON.stringify(storedUsers));
        localStorage.setItem(
          'incluaula.auth_session',
          JSON.stringify({ user: userObj, session: null }),
        );
      }

      announce?.('¡Registro completado! Tu interfaz se ha adaptado a tus necesidades.');
      onAuthSuccess?.(userObj, computedPrefs);
      navigate('home');
    } catch (err) {
      if (accountCreated) {
        setRegistrationPending(true);
        setFormNotice(
          'La cuenta se creó, pero no pudimos guardar todas las preferencias iniciales. Inicia sesión para volver a cargarlas.',
        );
        announce?.(
          'La cuenta se creó. Inicia sesión para que intentemos guardar tus recomendaciones de accesibilidad.',
        );
        navigate('login');
      } else {
        setFormError(err.message || 'Ocurrió un error al crear la cuenta. Intenta de nuevo.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-container" aria-labelledby="registro-title">
      <div className="auth-card">
        <header className="auth-header">
          <h1 id="registro-title">Crear una cuenta</h1>
          {totalSteps > 1 && (
            <div className="auth-steps">
              <p ref={stepHeadingRef} tabIndex={-1}>
                Paso {step} de 2 · {step === 1 ? 'Tus datos' : 'Tu accesibilidad'}
              </p>
              <div className="auth-progress" aria-hidden="true">
                <span className="is-done" />
                <span className={step === 2 ? 'is-done' : ''} />
              </div>
            </div>
          )}
        </header>

        {formError && (
          <div className="auth-alert error" role="alert">
            {formError}
          </div>
        )}
        {formNotice && (
          <div className="auth-alert success" role="status">
            {formNotice}{' '}
            <button type="button" className="text-link" onClick={() => navigate('login')}>
              Ir a iniciar sesión
            </button>
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleNextStep} noValidate className="auth-form">
            <fieldset className="field">
              <legend>¿Cómo usarás IncluAula?</legend>
              <div className="role-choice">
                {[
                  ['con_discapacidad', 'Estudiante', 'Aprendo con los materiales'],
                  ['profesional', 'Docente', 'Publico materiales y califico'],
                ].map(([value, label, hint]) => (
                  <label key={value} className={tipoUsuario === value ? 'selected' : ''}>
                    <input
                      type="radio"
                      name="tipoUsuario"
                      value={value}
                      checked={tipoUsuario === value}
                      onChange={() => setTipoUsuario(value)}
                    />
                    <span className="role-label">{label}</span>
                    <span className="role-hint">{hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor="reg-nombre">Nombre y apellidos</label>
              <input
                id="reg-nombre"
                ref={nombreRef}
                type="text"
                autoComplete="name"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                aria-describedby={errors.nombre ? 'error-nombre' : undefined}
                aria-invalid={errors.nombre ? 'true' : undefined}
                required
              />
              <ErrorMessage id="error-nombre">{errors.nombre}</ErrorMessage>
            </div>

            <div className="field">
              <label htmlFor="reg-correo">Correo electrónico</label>
              <input
                id="reg-correo"
                ref={correoRef}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                aria-describedby={errors.correo ? 'error-correo' : undefined}
                aria-invalid={errors.correo ? 'true' : undefined}
                required
              />
              <ErrorMessage id="error-correo">{errors.correo}</ErrorMessage>
            </div>

            <div className="field">
              <label htmlFor="reg-password">Contraseña</label>
              <p id="hint-password" className="field-hint">
                Al menos 6 caracteres.
              </p>
              <PasswordInput
                id="reg-password"
                inputRef={passwordRef}
                autoComplete="new-password"
                value={password}
                onChange={setPassword}
                shown={showPassword}
                onToggle={() => setShowPassword((p) => !p)}
                describedBy={['hint-password', errors.password ? 'error-password' : '']
                  .filter(Boolean)
                  .join(' ')}
                invalid={Boolean(errors.password)}
              />
              <ErrorMessage id="error-password">{errors.password}</ErrorMessage>
            </div>

            <button
              type="submit"
              className="button primary full-width"
              disabled={submitting || registrationPending}
            >
              {isTeacher ? (submitting ? 'Creando cuenta…' : 'Crear mi cuenta') : 'Continuar'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="auth-form">
            <fieldset className="field">
              <legend>
                ¿Necesitas algún apoyo? <span className="optional-tag">(opcional)</span>
              </legend>
              <p className="field-hint">
                Ajustamos la interfaz por ti. Puedes cambiarlo cuando quieras en Accesibilidad.
              </p>
              <div className="checkbox-group">
                {NECESIDADES.map(([tipo, label, desc]) => (
                  <label key={tipo} className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={discapacidades.includes(tipo)}
                      onChange={() => handleDiscapacidadChange(tipo)}
                      disabled={prefieroNoDecir}
                      aria-describedby={`necesidad-${tipo}`}
                    />
                    <span>
                      <span className="check-title">{label}</span>
                      <span id={`necesidad-${tipo}`} className="check-hint">
                        {desc}
                      </span>
                    </span>
                  </label>
                ))}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={prefieroNoDecir}
                    onChange={handlePrefieroNoDecirChange}
                  />
                  <span className="check-title">Prefiero no decirlo</span>
                </label>
              </div>
            </fieldset>

            <div className="field">
              <label className="consent-checkbox">
                <input
                  id="reg-consentimiento"
                  ref={consentimientoRef}
                  type="checkbox"
                  checked={consentimiento}
                  onChange={(e) => setConsentimiento(e.target.checked)}
                  aria-describedby={errors.consentimiento ? 'error-consentimiento' : undefined}
                  aria-invalid={errors.consentimiento ? 'true' : undefined}
                  required
                />
                <span>
                  Consiento el tratamiento de mis datos de accesibilidad para adaptar la interfaz.
                </span>
              </label>
              <ErrorMessage id="error-consentimiento">{errors.consentimiento}</ErrorMessage>
            </div>

            <button
              type="submit"
              className="button primary full-width"
              disabled={submitting || registrationPending}
            >
              {submitting ? 'Creando cuenta…' : 'Crear mi cuenta'}
            </button>
            <button
              type="button"
              className="text-button back-button"
              onClick={() => setStep(1)}
              disabled={submitting}
            >
              <ArrowLeft size={16} /> Volver
            </button>
          </form>
        )}

        {step === 1 && (
          <p className="auth-footer-text">
            ¿Ya tienes cuenta?{' '}
            <button type="button" className="text-link" onClick={() => navigate('login')}>
              Iniciar sesión
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
