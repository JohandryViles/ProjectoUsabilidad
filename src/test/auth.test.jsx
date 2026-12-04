import { describe, expect, it, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'framer-motion';
import App from '../App.jsx';
import { preferenciasPorPerfil, DEFAULTS } from '../preferences.js';

function renderApp(hash = '#/inicio') {
  window.history.replaceState(null, '', `/${hash}`);
  return render(
    <LazyMotion features={domAnimation} strict>
      <App />
    </LazyMotion>,
  );
}

afterEach(() => {
  localStorage.clear();
});

// ─────────────────────────────────────────────
// 1. preferenciasPorPerfil devuelve lo correcto
// ─────────────────────────────────────────────
describe('preferenciasPorPerfil', () => {
  it('sin discapacidades devuelve DEFAULTS', () => {
    expect(preferenciasPorPerfil([])).toEqual(DEFAULTS);
    expect(preferenciasPorPerfil('profesional')).toEqual(DEFAULTS);
    expect(preferenciasPorPerfil([])).toEqual(DEFAULTS);
  });

  it('visual activa contraste, 150%, tts, strongFocus, bigCursor, underlineLinks', () => {
    const p = preferenciasPorPerfil(['visual']);
    expect(p.theme).toBe('contrast');
    expect(p.size).toBe(150);
    expect(p.tts).toBe(true);
    expect(p.strongFocus).toBe(true);
    expect(p.bigCursor).toBe(true);
    expect(p.underlineLinks).toBe(true);
  });

  it('auditiva activa captionsLarge', () => {
    const p = preferenciasPorPerfil(['auditiva']);
    expect(p.captionsLarge).toBe(true);
    expect(p.tts).toBe(false);
  });

  it('cognitiva activa pictograms, readingMode, legibleFont, readingGuide, reducedMotion', () => {
    const p = preferenciasPorPerfil(['cognitiva']);
    expect(p.pictograms).toBe(true);
    expect(p.readingMode).toBe(true);
    expect(p.legibleFont).toBe(true);
    expect(p.readingGuide).toBe(true);
    expect(p.reducedMotion).toBe(true);
  });

  it('motriz activa strongFocus y bigCursor', () => {
    const p = preferenciasPorPerfil(['motriz']);
    expect(p.strongFocus).toBe(true);
    expect(p.bigCursor).toBe(true);
  });

  it('múltiples discapacidades acumula todas las preferencias', () => {
    const p = preferenciasPorPerfil(['visual', 'auditiva', 'cognitiva']);
    expect(p.theme).toBe('contrast');
    expect(p.captionsLarge).toBe(true);
    expect(p.pictograms).toBe(true);
    expect(p.tts).toBe(true);
  });
});

// ─────────────────────────────────────────────
// 2. Errores del formulario de registro
// ─────────────────────────────────────────────
describe('formulario de registro (Registro.jsx)', () => {
  it('muestra error en nombre vacío y pone el foco en ese campo', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    const boton = screen.getByRole('button', { name: /Continuar al paso 2/i });
    await user.click(boton);
    expect(await screen.findByText(/Ingresa tu nombre y apellido/i)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/Nombre y apellidos/i));
  });

  it('muestra error en correo inválido', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    await user.type(screen.getByLabelText(/Nombre y apellidos/i), 'Test User');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'correo-malo');
    await user.type(screen.getByLabelText(/^Contrase/i, { selector: 'input' }), '123456');
    await user.click(screen.getByRole('button', { name: /Continuar al paso 2/i }));
    expect(await screen.findByText(/no tiene un formato válido/i)).toBeTruthy();
  });

  it('muestra error en contraseña corta', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    await user.type(screen.getByLabelText(/Nombre y apellidos/i), 'Test User');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'test@test.com');
    await user.type(screen.getByLabelText(/^Contrase/i, { selector: 'input' }), '123');
    await user.click(screen.getByRole('button', { name: /Continuar al paso 2/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/al menos 6 caracteres/i);
  });

  it('avanza al paso 2 con datos válidos', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    await user.type(screen.getByLabelText(/Nombre y apellidos/i), 'Ana García');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'ana@test.com');
    await user.type(screen.getByLabelText(/^Contrase/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /Continuar al paso 2/i }));
    expect(await screen.findByText(/Perfil de accesibilidad/i)).toBeTruthy();
  });

  it('en paso 2 muestra error si no se acepta el consentimiento', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    // Paso 1
    await user.type(screen.getByLabelText(/Nombre y apellidos/i), 'Ana García');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'ana@test.com');
    await user.type(screen.getByLabelText(/^Contrase/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /Continuar al paso 2/i }));
    // Paso 2 sin consentimiento
    const botonCrear = await screen.findByRole('button', { name: /Crear mi cuenta/i });
    await user.click(botonCrear);
    expect(await screen.findByText(/Debes aceptar el consentimiento/i)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: /Consiento/ }));
  });

  it('registra un perfil visual de demostración y aplica sus preferencias', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    await user.type(screen.getByLabelText(/Nombre y apellidos/i), 'Ana García');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'ana@test.com');
    await user.type(screen.getByLabelText(/^Contrase/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /Continuar al paso 2/i }));
    await user.click(screen.getByLabelText(/Discapacidad visual/i));
    await user.click(screen.getByLabelText(/Consiento el tratamiento/i));
    await user.click(screen.getByRole('button', { name: /Crear mi cuenta/i }));

    await waitFor(() => expect(window.location.hash).toBe('#/inicio'));
    expect(document.documentElement.dataset.theme).toBe('contrast');
    expect(document.documentElement.style.getPropertyValue('--font-scale')).toBe('1.5');
    const [savedUser] = JSON.parse(localStorage.getItem('incluaula.simulated_users'));
    expect(savedUser.discapacidades).toEqual(['visual']);
    expect(savedUser.preferencias.tts).toBe(true);
    expect(savedUser.password).toBeUndefined();
  });

  it('registra una cuenta profesional con rol docente y muestra Preparar material', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    await user.type(screen.getByLabelText(/Nombre y apellidos/i), 'Docente de prueba');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'docente.nuevo@test.com');
    await user.type(screen.getByLabelText(/^Contrase/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('radio', { name: /Profesional \/ docente/i }));
    await user.click(screen.getByRole('button', { name: /Continuar al paso 2/i }));
    expect(screen.getByText(/Configuración de la cuenta docente/i)).toBeTruthy();
    expect(screen.queryByText(/Información de accesibilidad/i)).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Consiento el tratamiento/i })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Crear mi cuenta/i }));

    await waitFor(() => expect(window.location.hash).toBe('#/inicio'));
    const [savedUser] = JSON.parse(localStorage.getItem('incluaula.simulated_users'));
    expect(savedUser.tipo_usuario).toBe('profesional');
    expect(savedUser.rol).toBe('docente');
    expect(
      within(screen.getByRole('navigation', { name: 'Navegación principal' })).getByRole('link', {
        name: 'Preparar material',
      }),
    ).toBeTruthy();
  });

  it('el botón mostrar contraseña alterna el tipo del campo', async () => {
    const user = userEvent.setup();
    renderApp('#/registro');
    const passInput = screen.getByLabelText(/^Contrase/i, { selector: 'input' });
    expect(passInput.type).toBe('password');
    const toggleBtn = screen.getByRole('button', { name: 'Mostrar contraseña' });
    await user.click(toggleBtn);
    expect(passInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' })).toBeTruthy();
  });
});

// ─────────────────────────────────────────────
// 3. Estudiante NO ve "Preparar material" en el nav
// ─────────────────────────────────────────────
describe('control de acceso por rol', () => {
  it('sin sesión no muestra el menú lateral, solo el acceso arriba a la derecha', () => {
    renderApp('#/inicio');
    expect(screen.queryByRole('navigation', { name: 'Navegación principal' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Preparar material' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe(
      '#/ingresar',
    );
  });

  it('con sesión de estudiante no muestra "Preparar material" en el nav', () => {
    localStorage.setItem(
      'incluaula.auth_session',
      JSON.stringify({
        user: {
          id: 'e1',
          email: 'est@test.com',
          nombre: 'Estudiante Test',
          rol: 'estudiante',
          tipo_usuario: 'con_discapacidad',
          discapacidades: [],
          preferencias: {},
          consentimiento_datos: true,
        },
        session: null,
      }),
    );
    renderApp('#/inicio');
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).queryByRole('link', { name: 'Preparar material' })).toBeNull();
  });

  it('con sesión de docente SÍ muestra "Preparar material" en el nav', () => {
    localStorage.setItem(
      'incluaula.auth_session',
      JSON.stringify({
        user: {
          id: 'd1',
          email: 'doc@test.com',
          nombre: 'Docente Test',
          rol: 'docente',
          tipo_usuario: 'profesional',
          discapacidades: [],
          preferencias: {},
          consentimiento_datos: true,
        },
        session: null,
      }),
    );
    renderApp('#/inicio');
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByRole('link', { name: 'Preparar material' })).toBeTruthy();
  });
  it('sin sesión lleva al inicio y no muestra menús de navegación', async () => {
    localStorage.clear();
    renderApp('#/biblioteca');
    expect(screen.queryByRole('navigation', { name: 'Navegación principal' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Navegación móvil' })).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe('#/inicio'));
    expect(screen.getByRole('button', { name: /Crear cuenta/ })).toBeTruthy();
  });

  it('un estudiante no abre Preparar material escribiendo la ruta directamente', async () => {
    localStorage.setItem(
      'incluaula.auth_session',
      JSON.stringify({ user: { id: 'student-route', nombre: 'Estudiante', rol: 'estudiante' } }),
    );
    renderApp('#/herramientas');
    await waitFor(() => expect(window.location.hash).toBe('#/inicio'));
    expect(screen.queryByText(/pide a la IA sus apoyos/)).toBeNull();
  });
  it('inicia el perfil docente de demostración y abre sus herramientas', async () => {
    const user = userEvent.setup();
    renderApp('#/ingresar');
    await user.click(screen.getByRole('button', { name: /Docente/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/herramientas'));
    expect(
      within(screen.getByRole('navigation', { name: 'Navegación principal' })).getByRole('link', {
        name: 'Preparar material',
      }),
    ).toBeTruthy();
  });
});
