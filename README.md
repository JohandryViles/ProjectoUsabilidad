# IncluAula IA — Interfaz del integrante A

Frontend en React, Framer Motion y Lucide React. Requiere Node.js 22.13 o posterior compatible (también Node.js 24). Ejecutar `npm install` y `npm run dev`, que levanta el frontend y el servidor de IA del integrante B (ver [Integrante B](#integrante-b--multimedia-e-ia)). Para generar la versión de publicación: `npm run build`. Vite produce `dist/`.

## Alcance

- Registro en dos pasos e inicio de sesión; perfiles de accesibilidad con preferencias guardadas en Supabase, rutas limitadas por sesión y herramientas IA visibles solo para cuentas con rol docente.

- Sistema de diseño con tokens semánticos en `src/styles.css`: colores, tipografías, espaciado, radios, foco y superficies.
- Temas claro, oscuro y alto contraste; texto al 100 %, 112 %, 125 % y 150 %; espaciado de lectura; reducción de movimiento y modo concentración.
- Layout adaptable, navegación, biblioteca de muestra, búsqueda, filtros y favoritos locales.
- Panel modal de preferencias con controles nativos, foco contenido en el panel, cierre con Escape y restauración del foco.
- Enlace para saltar al contenido, regiones semánticas, nombres de controles, estados de selección y avisos para lectores de pantalla.
- Preferencias persistentes en localStorage y, cuando hay una sesión Supabase, sincronizadas con el perfil. Si el almacenamiento local falla, los controles siguen funcionando durante la visita y se muestra un aviso.
- Animaciones con Framer Motion; se respeta `prefers-reduced-motion` y la preferencia interna. Iconos de Lucide React.
- Rutas `#/inicio`, `#/biblioteca` y `#/guardados` compatibles con enlaces directos y con Atrás/Adelante del navegador.
- Tipografía mínima de 0.75 rem (12 px al tamaño normal); bordes interactivos independientes de los separadores decorativos.
- Menú de accesibilidad ampliado: color suave o en grises, texto al 150 %, letra más legible, guía de lectura, modo lectura con salida visible, lectura en voz alta con velocidad, subtítulos grandes, pictogramas por defecto, foco más visible, enlaces subrayados y cursor grande (ver `AUDITORIA.md`, sección 3).

## Límites de integración

La biblioteca muestra los materiales que publican los docentes (tabla `materials` y bucket `materiales` de Supabase) y cuatro de ejemplo. Si el servidor no responde, se ven solo los ejemplos. Cada material tiene su página (`#/material/<id>`) con el PDF, la imagen, el video o el texto, la transcripción aprobada y los apoyos publicados. El docente puede alternar entre «Vista docente» y «Vista estudiante». El registro y el login usan Supabase cuando está configurado; sin Supabase, se usan perfiles simulados en el navegador, sin autenticación real.

## Componentes

`src/main.jsx` monta la aplicación. `App` coordina el layout y los estados. `Layout` reúne la navegación y la cabecera. `HomeIntro` presenta el inicio. `MaterialCard` presenta una tarjeta. `Preferences` reúne preferencias. `Switch` asocia nombre y descripción. `Modal` usa el elemento nativo `dialog`. `IconButton` exige una etiqueta accesible. `icons.jsx` oculta los iconos decorativos del árbol accesible. `useNavigation` sincroniza la vista con la URL. Las funciones de validación y lectura de preferencias están en `src/preferences.js`.

Framer Motion usa `LazyMotion` y carga sus funciones de animación en un archivo separado.

## Tokens y estados

Los temas redefinen las variables `--bg`, `--surface`, `--surface-soft`, `--text`, `--muted`, `--border`, `--primary`, `--primary-hover`, `--on-primary`, `--accent` y `--focus` sin cambiar los componentes. Los atributos `data-theme`, `data-spacing`, `data-motion` y `data-focus` del elemento raíz reflejan las preferencias. `--font-scale` escala la tipografía en rem.

La paleta de referencia Blue Hour usa `#111522`, `#1E263B`, `#303D59`, `#536684`, `#98A9C4` y `#DCE3EF`. El tema claro combina superficies azul hielo con texto azul profundo; el oscuro invierte esa relación. Alto contraste usa azul hielo sobre azul noche y refuerza los bordes. Los tonos intermedios se asignan a bordes, superficies e ilustraciones según el contraste de cada combinación. Las superficies más claras son variantes de la misma paleta.

La tipografía usa fuentes del sistema; no hace solicitudes a Google Fonts. Los favoritos se guardan en el navegador. Las preferencias se guardan allí y se sincronizan con Supabase cuando hay sesión; no representan progreso académico real.

## Comprobaciones del frontend

`npm run check` ejecuta lint, las pruebas de regresión del frontend y del servidor, y la compilación. `npm run format:check` comprueba el formato. Las pruebas cubren nombres accesibles, iconos decorativos, guardados, descripciones de interruptores, persistencia, rutas y búsqueda sin tildes. Las pruebas de paleta leen los tokens reales de CSS y verifican texto y botones a 4.5:1 o más, texto a 7:1 o más en alto contraste, y bordes de controles y foco a 3:1 o más. La configuración de GitHub Actions ejecuta esas mismas comprobaciones cuando el repositorio se aloja en GitHub.

`npm run audit:axe` comprueba las vistas de inicio, biblioteca, herramientas y clase, incluido el diálogo de preferencias y el glosario desplegable. jsdom no evalúa contraste visual; la paleta tiene pruebas separadas y Lighthouse se ejecuta en un navegador real con `npm run audit:lighthouse -- http://localhost:5173/#/clase --only-categories=accessibility` mientras `npm run dev` está activo.

`npm run test:simulation` recorre con datos ficticios la consulta de transcripción aprobada y la apertura/cierre del glosario. Es una prueba funcional automatizada; no sustituye las sesiones con participantes reales ni genera sus métricas.

Esta implementación incluye mecanismos de accesibilidad, pero no constituye una certificación ni sustituye la evaluación asignada al integrante C.

## Integrante B — Multimedia e IA

Backend en `server/` (Node.js + Express 5) y vista «Preparar material» (`#/herramientas`) en `src/features/`. El docente sigue tres pasos: sube el material (queda publicado en la biblioteca), elige los apoyos que la IA debe proponer y los revisa y publica con una sola confirmación. Los subtítulos en directo están en una pestaña aparte. Toda salida de IA es un borrador editable: los estudiantes solo ven lo que el docente aprueba. La auditoría del frontend está en [`AUDITORIA.md`](AUDITORIA.md).

### Puesta en marcha

1. `npm install`
2. Copia .env.example a .env. Usa AI_PROVIDER=demo para respuestas de ejemplo, AI_PROVIDER=gemini con GEMINI_API_KEY de Google AI Studio o AI_PROVIDER=claude con ANTHROPIC_API_KEY. Sin AI_PROVIDER se mantiene la selección anterior. Usa un proyecto sin facturación para el ensayo gratuito.
3. `npm run dev` levanta Vite y la API (puerto 8787). Vite redirige `/api` al servidor. Por separado: `npm run dev:web` y `npm run dev:server`.

Gemini usa gemini-3.1-flash-lite por defecto. GEMINI_MODEL permite elegir otro Flash compatible. Ambos proveedores devuelven JSON estructurado y reciben únicamente contenido del curso. Las claves se configuran en el servidor y Johandry las carga en Vercel. Usa material sin datos personales. Los subtítulos en directo usan la Web Speech API del navegador (Chrome y Edge); en Firefox se pueden escribir las frases a mano.

### Endpoints

| Ruta                                     | Uso                                                        | RF           |
| ---------------------------------------- | ---------------------------------------------------------- | ------------ |
| `GET /api/health`                        | Modo activo: `claude` o `demo`                             | —            |
| `POST /api/ai/summary`                   | Resumen en lenguaje claro (≤ 150 palabras)                 | RF-12, RF-15 |
| `POST /api/ai/glossary`                  | Glosario con definición y ejemplo cotidiano                | RF-12, RF-16 |
| `POST /api/ai/plain-language`            | «Explicar más fácil», conservando el original              | RF-13, RF-21 |
| `POST /api/ai/alt-text`                  | Descripción de imagen o gráfico (PNG/JPG/WEBP/GIF, ≤ 5 MB) | RF-03, RF-11 |
| `GET /api/pictograms?text=`              | Pictogramas de ARASAAC por palabra, con atribución         | RF-17        |
| `POST/GET/PUT /api/transcripts[/:id]`    | Guardar, revisar y aprobar transcripciones                 | RF-01, RF-10 |
| `GET /api/transcripts/:id/vtt` · `/txt`  | Descarga de subtítulos WebVTT o texto                      | RF-05        |
| `GET /api/materials[/:id]`               | Biblioteca y detalle de un material (lectura abierta)      | RF-09        |
| `POST/PUT/DELETE /api/materials[/:id]`   | Crear, editar y borrar materiales (solo docente)           | RF-09        |
| `PUT /api/materials/:id/file`            | Archivo en bruto: PDF, PNG, JPG o WEBP de hasta 4 MB       | RF-09        |
| `GET/PUT /api/materials/:id/adaptations` | Borrador (solo docente) y versión publicada                | RF-12, RF-13 |
| `GET/POST /api/materias[/:id]`           | Materias con sus materiales y tareas                       | —            |
| `POST /api/materials/:id/entregas`       | El estudiante entrega una tarea (texto y archivo)          | —            |
| `POST /api/entregas/:id/sugerencia`      | Nota propuesta por la IA según la rúbrica (solo docente)   | —            |
| `PUT /api/entregas/:id/calificacion`     | Guardar o publicar la nota y la retroalimentación          | —            |
| `GET/POST /api/entregas/:id/comentarios` | Comentarios tras publicar la nota                          | —            |

### Tareas, entregas y calificaciones

- **Docente**: al crear una actividad en «Preparar material», marca «Los estudiantes entregan esta actividad» y define la fecha límite, la rúbrica y si la IA propone la nota. En «Materias» ve las entregas por calificar. En cada entrega, la IA propone en segundos la nota por criterio y un comentario; el docente la edita y la publica, la guarda como borrador o la devuelve para corregir. El libro de calificaciones de cada materia se descarga en CSV.
- **Estudiante**: en «Materias» y «Pendientes» ve sus tareas por materia y por fecha. Entrega texto o un archivo (PDF o imagen), ve su nota con el desglose de la rúbrica cuando el docente la publica y puede comentarla.
- **Datos de ejemplo**: el interruptor de «Materias» y «Pendientes» carga tareas y entregas en todos los estados (pendiente, entregada, con retraso, calificada, devuelta). Funciona sin servidor y guarda los cambios solo en el navegador; sirve para probar las dos vistas con las cuentas de ejemplo de «Iniciar sesión».
- **En local sin Supabase**, la API reconoce la cuenta de ejemplo con la que se entró, así que se puede entregar como estudiante y calificar como docente con datos reales del servidor.

Las tareas, las entregas y las calificaciones están descritas en [`docs/tareas-api.md`](docs/tareas-api.md), con el resto de rutas.

El límite de 4 MB por archivo viene del cuerpo máximo de 4,5 MB de las funciones de Vercel. `supabase/schema.sql` crea la tabla, los ejemplos y el bucket; se ejecuta completo en el SQL Editor o con `supabase db query --linked --project-ref <ref> -f <ruta absoluta>/supabase/schema.sql`.

Los errores responden `{ error: { code, message, field } }` con un mensaje en español que indica cómo corregir el problema. Con las variables de Supabase, las cuentas, los roles y los datos se guardan en Supabase. Sin esas variables, los datos de la API van a `server/data/db.json` y la autenticación se simula localmente.

### Pruebas

`npm test` incluye las pruebas del servidor (`server/test/`: VTT, validación, flujo de aprobación, cliente de IA simulado y ARASAAC simulado) y las de la vista de herramientas (`src/test/tools.test.jsx`). No hacen llamadas reales a la IA ni a ARASAAC.

Los pictogramas son de Sergio Palao, origen ARASAAC (https://arasaac.org), licencia CC BY-NC-SA, propiedad del Gobierno de Aragón (España).
