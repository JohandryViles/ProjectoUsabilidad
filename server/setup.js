import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { createDefaultAiService } from './lib/ai.js';
import { createPictogramService } from './lib/arasaac.js';
import { createOpenAuth, createSupabaseAuth } from './lib/auth.js';
import { createFileStore, createSupabaseStore } from './lib/store.js';

const here = dirname(fileURLToPath(import.meta.url));

/** Devuelve la URL y la service_role key de Supabase si están configuradas. */
export function supabaseConfig(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

/**
 * Crea la app con las dependencias según el entorno:
 * - con Supabase: cuentas reales, roles y datos en la base de datos;
 * - sin Supabase: archivo JSON local y sin cuentas (todo como docente).
 */
export function createAppFromEnv(env = process.env) {
  const ai = createDefaultAiService(env);
  const sb = supabaseConfig(env);
  let store;
  let auth;
  if (sb) {
    const client = createClient(sb.url, sb.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    store = createSupabaseStore(client);
    auth = createSupabaseAuth(client);
  } else {
    store = createFileStore(env.DATA_DIR || join(here, 'data'));
    auth = createOpenAuth();
  }
  const app = createApp({ ai, pictos: createPictogramService(), store, auth });
  return { app, ai, storage: sb ? 'supabase' : 'file' };
}
