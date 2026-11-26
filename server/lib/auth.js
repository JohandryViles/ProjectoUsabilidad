/**
 * Autenticación de la API.
 *
 * Un servicio de auth expone `verify(token)`, que devuelve `{ id, email, rol }` o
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
        .select('rol')
        .eq('id', data.user.id)
        .maybeSingle();
      if (perfilError) throw new Error(`Supabase: ${perfilError.message}`);

      const user = { id: data.user.id, email: data.user.email, rol: perfil?.rol ?? 'estudiante' };
      if (cache.size > 500) cache.clear();
      cache.set(token, { user, expires: Date.now() + cacheMs });
      return user;
    },
  };
}

/**
 * Modo local sin Supabase: no hay cuentas, así que toda petición se trata como
 * de un docente para poder usar las herramientas durante el desarrollo.
 */
export function createOpenAuth() {
  const user = { id: 'local', email: null, rol: 'docente' };
  return { anonymous: user, verify: async () => user };
}

/** Auth para pruebas: un mapa token → usuario. */
export function createTokenAuth(users) {
  return { anonymous: null, verify: async (token) => users[token] ?? null };
}
