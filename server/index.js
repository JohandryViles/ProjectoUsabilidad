import { MODEL } from './lib/ai.js';
import { createAppFromEnv } from './setup.js';

const port = Number(process.env.PORT) || 8787;
const { app, ai, storage } = createAppFromEnv();

app.listen(port, () => {
  console.log(`IncluAula IA · API en http://localhost:${port}/api`);
  console.log(
    ai.mode === 'claude'
      ? `Modo IA: Claude (${MODEL}).`
      : ai.mode === 'gemini'
        ? 'Modo IA: Gemini Flash.'
        : 'Modo IA: demo. Las respuestas son de ejemplo.',
  );
  console.log(
    storage === 'supabase'
      ? 'Datos y cuentas: Supabase.'
      : 'Datos: archivo local (server/data). Sin Supabase no hay cuentas: todo se trata como docente.',
  );
});
