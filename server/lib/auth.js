/**
 * Autenticación de la API.
 *
 * Un servicio de auth expone `verify(token)`, que devuelve `{ id, email, rol, nombre }` o
 * `null` si el token no es válido. `anonymous` es el usuario que se asume cuando la
 * petición no trae token (null = sin sesión).
 */

/**
 * Valida el access token de Supabase y busca el rol en `perfiles`.
 * `supabase` debe usar la service_role key para poder leer cualquier perfil.
 */
export function createSupabaseAuth(supabase, { cacheMs = 30_000 } = {}) {
  const cache = new Map();
  return {
    anonymous: null,
    async verify(token) {
      const hit = cache.get(token);
      if (hit && hit.expires > Date.now()) return hit.user;

      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user) return null;
      const { data: perfil, error: perfilError } = await supabase
        .from('perfiles')
        .select('rol, nombre')
        .eq('id', data.user.id)
        .maybeSingle();
      if (perfilError) throw new Error(`Supabase: ${perfilError.message}`);

      const user = {
        id: data.user.id,
        email: data.user.email,
        rol: perfil?.rol ?? 'estudiante',
        nombre: perfil?.nombre || data.user.user_metadata?.nombre || '',
      };
      if (cache.size > 500) cache.clear();
      cache.set(token, { user, expires: Date.now() + cacheMs });
      return user;
    },
  };
}

/**
 * Modo local sin Supabase: no hay cuentas, así que toda petición se trata como
 * de un docente para poder usar las herramientas durante el desarrollo.
 * Para probar las tareas como estudiante, el navegador envía la cuenta de ejemplo
 * elegida en `X-Demo-User: id|rol|nombre` (ver `fromDemoHeader`).
 */
export function createOpenAuth() {
  const user = { id: 'local', email: null, rol: 'docente', nombre: 'Docente local' };
  return { anonymous: user, verify: async () => user, acceptsDemoUser: true };
}

/** Lee `X-Demo-User` (`id|rol|nombre`, nombre codificado como URI). Null si no es válido. */
export function fromDemoHeader(value) {
  const [id, rol, nombre = ''] = String(value ?? '').split('|');
  if (!/^[\w-]{1,64}$/.test(id ?? '') || !['docente', 'estudiante'].includes(rol)) return null;
  let name = '';
  try {
    name = decodeURIComponent(nombre).trim().slice(0, 80);
  } catch {
    // Un nombre mal codificado no impide identificar la cuenta.
  }
  return { id, email: null, rol, nombre: name };
}

/** Auth para pruebas: un mapa token → usuario. */
export function createTokenAuth(users) {
  return { anonymous: null, verify: async (token) => users[token] ?? null };
}
