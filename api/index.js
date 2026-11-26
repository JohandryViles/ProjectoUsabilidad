// Función serverless de Vercel: todas las rutas /api/* llegan aquí (ver vercel.json).
import { createAppFromEnv } from '../server/setup.js';

const { app } = createAppFromEnv();

export default app;
