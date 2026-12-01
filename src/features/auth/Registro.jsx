import { useState, useRef } from 'react';
import { supabase } from '../../api/supabase.js';
import { preferenciasPorPerfil } from '../../preferences.js';
import { ArrowRight, Check, Eye, EyeOff, ShieldCheck, UserPlus } from '../../components/icons.jsx';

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
    if (validateStep1()) {
      setErrors({});
      setStep(2);
    }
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
        <div className="auth-header">
          <div className="auth-icon-badge">
            <UserPlus size={24} />
          </div>
          <h2 id="registro-title">Crear tu cuenta en IncluAula</h2>
          <p>
            Paso {step} de 2:{' '}
            {step === 1
              ? 'Datos personales y rol'
              : tipoUsuario === 'profesional'
                ? 'Configuración docente'
                : 'Perfil de accesibilidad'}
          </p>
        </div>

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
            <div className="field">
              <label htmlFor="reg-nombre">Nombre y apellidos</label>
              <input
                id="reg-nombre"
                ref={nombreRef}
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                aria-describedby={errors.nombre ? 'error-nombre' : undefined}
                aria-invalid={errors.nombre ? 'true' : undefined}
                placeholder="Ej.: Sofía Valdivieso"
                required
              />
              {errors.nombre && (
                <span id="error-nombre" className="field-error" role="alert">
                  {errors.nombre}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="reg-correo">Correo electrónico</label>
              <input
                id="reg-correo"
                ref={correoRef}
                type="email"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                aria-describedby={errors.correo ? 'error-correo' : undefined}
                aria-invalid={errors.correo ? 'true' : undefined}
                placeholder="ejemplo@correo.com"
                required
              />
              {errors.correo && (
                <span id="error-correo" className="field-error" role="alert">
                  {errors.correo}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="reg-password">Contraseña</label>
              <div className="password-input-wrapper">
                <input
                  id="reg-password"
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby={errors.password ? 'error-password' : 'hint-password'}
                  aria-invalid={errors.password ? 'true' : undefined}
                  placeholder="Mínimo 6 caracteres"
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
              <small id="hint-password" className="field-hint">
                Usa al menos 6 caracteres.
              </small>
              {errors.password && (
                <span id="error-password" className="field-error" role="alert">
                  {errors.password}
                </span>
              )}
            </div>

            <fieldset className="field">
              <legend>Tipo de usuario</legend>
              <div className="radio-group" role="radiogroup">
                <label
                  className={`radio-label ${tipoUsuario === 'con_discapacidad' ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="tipoUsuario"
                    value="con_discapacidad"
                    checked={tipoUsuario === 'con_discapacidad'}
                    onChange={() => setTipoUsuario('con_discapacidad')}
                  />
                  <span>Persona con discapacidad</span>
                </label>
                <label className={`radio-label ${tipoUsuario === 'profesional' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="tipoUsuario"
                    value="profesional"
                    checked={tipoUsuario === 'profesional'}
                    onChange={() => setTipoUsuario('profesional')}
                  />
                  <span>Profesional / docente</span>
                </label>
              </div>
              <small className="field-hint">
                Si eliges Profesional / docente, tu cuenta tendrá acceso a las herramientas para
                docentes.
              </small>
            </fieldset>

            <div className="form-actions">
              <button type="submit" className="button primary full-width">
                Continuar al paso 2 <ArrowRight size={18} />
              </button>
            </div>

            <p className="auth-footer-text">
              ¿Ya tienes cuenta?{' '}
              <button type="button" className="text-link" onClick={() => navigate('login')}>
                Inicia sesión aquí
              </button>
            </p>
          </form>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="auth-form">
            {tipoUsuario === 'profesional' ? (
              <fieldset className="field">
                <legend>Configuración de la cuenta docente</legend>
                <p className="field-intro">
                  Tu cuenta tendrá acceso a las herramientas para docentes y empezará con las
                  preferencias estándar. Puedes ajustar las opciones de accesibilidad después desde
                  el menú de preferencias.
                </p>
              </fieldset>
            ) : (
              <>
                <fieldset className="field">
                  <legend>
                    Información de accesibilidad <span className="optional-tag">(opcional)</span>
                  </legend>
                  <p className="field-intro">
                    Selecciona las opciones que apliquen para que IncluAula adapte la interfaz
                    automáticamente a tus necesidades:
                  </p>

                  <div className="checkbox-group">
                    {[
                      [
                        'visual',
                        'Discapacidad visual (activa alto contraste, tamaño 150%, lectura en voz alta y cursor grande)',
                      ],
                      ['auditiva', 'Discapacidad auditiva (activa subtítulos grandes por defecto)'],
                      [
                        'cognitiva',
                        'Discapacidad cognitiva o del neurodesarrollo (activa pictogramas, modo lectura y letra legible)',
                      ],
                      ['motriz', 'Discapacidad motriz (activa foco reforzado y cursor grande)'],
                    ].map(([tipo, desc]) => (
                      <label key={tipo} className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={discapacidades.includes(tipo)}
                          onChange={() => handleDiscapacidadChange(tipo)}
                          disabled={prefieroNoDecir}
                        />
                        <span>{desc}</span>
                      </label>
                    ))}

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={prefieroNoDecir}
                        onChange={handlePrefieroNoDecirChange}
                      />
                      <span>Prefiero no decirlo (usará la configuración estándar)</span>
                    </label>
                  </div>
                </fieldset>
              </>
            )}

            {tipoUsuario !== 'profesional' && (
              <div className="consent-block">
                <div className="consent-icon">
                  <ShieldCheck size={20} />
                </div>
                <div className="consent-text">
                  <label className="checkbox-label consent-checkbox">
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
                      Consiento el tratamiento de mis datos de accesibilidad para personalizar la
                      interfaz. Puedo cambiar mis preferencias en cualquier momento desde el menú de
                      accesibilidad.
                    </span>
                  </label>
                  {errors.consentimiento && (
                    <span id="error-consentimiento" className="field-error" role="alert">
                      {errors.consentimiento}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="form-actions dual-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setStep(1)}
                disabled={submitting}
              >
                Volver al paso 1
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={submitting || registrationPending}
              >
                {submitting ? 'Creando cuenta…' : 'Crear mi cuenta'} <Check size={18} />
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
