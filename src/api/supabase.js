import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Cliente de Supabase para el navegador (cuentas, sesión y perfil).
 * Usa la anon key, que es pública: lo que puede hacer cada usuario lo limita RLS.
 * Es `null` si faltan las variables (por ejemplo, en local sin .env o en pruebas).
 */
export const supabase = url && anonKey ? createClient(url, anonKey) : null;

/** Access token de la sesión actual, o null si no hay sesión. */
export async function getAccessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
