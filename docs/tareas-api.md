# Tareas, entregas y calificaciones: contrato

Este documento fija las formas de datos y las rutas antes de repartir el trabajo. El frontend
puede avanzar con los datos de ejemplo de `src/data/course-demo.js`, que tienen esta misma forma.

## Reparto

| Bloque | Responsable | Alcance                                                                 |
| ------ | ----------- | ----------------------------------------------------------------------- |
| Fase 0 | Johandry    | Este contrato, `supabase/schema.sql`, datos de ejemplo y rutas vacías   |
| 1      | Johandry    | API, almacenes (archivo y Supabase), IA de calificación y pruebas       |
| 2      | Andy        | Vista docente: tarea en el asistente, materias, entregas y calificar    |
| 3      | Alejo       | Vista estudiante: materias, tarea, entrega, resultado y modo de ejemplo |

## Modelo

**Materia**

```json
{ "id": "matematicas", "name": "Matemáticas", "description": "…", "color": "azul" }
```

`color`: `azul | verde | ambar | violeta | rojo`. Un material pertenece a una materia por
`materiaId`. Los materiales sin `materiaId` se agrupan por su `subject`.

**Tarea**: un material con `kind: "Actividad"` y `acceptsSubmissions: true`. Campos nuevos del
material:

| Campo                | Tipo                                | Por defecto |
| -------------------- | ----------------------------------- | ----------- |
| `materiaId`          | `string \| null`                    | `null`      |
| `dueAt`              | ISO 8601 o `null`                   | `null`      |
| `maxPoints`          | número de 1 a 1000                  | `10`        |
| `rubric`             | `[{ criterion, points }]`, hasta 10 | `[]`        |
| `acceptsSubmissions` | booleano                            | `false`     |
| `gradingMode`        | `"manual" \| "ia"`                  | `"manual"`  |

Si hay rúbrica, `maxPoints` es la suma de sus puntos. Con `gradingMode: "ia"` la pantalla de
calificar pide la sugerencia de la IA al abrirse. La nota nunca se publica sin que el docente la
confirme.

**Entrega**

```json
{
  "id": "uuid",
  "materialId": "geometria",
  "studentId": "uuid",
  "studentName": "Sofía Valdivieso",
  "text": "Encontré un reloj, un plato…",
  "file": { "url": "/api/entregas/<id>/file", "type": "image/png", "name": "dibujo.png" },
  "status": "entregada",
  "late": false,
  "submittedAt": "2026-12-04T15:00:00.000Z",
  "grade": {
    "score": 8,
    "maxPoints": 10,
    "feedback": "Muy buen trabajo…",
    "criteria": [{ "criterion": "…", "points": 4, "score": 3, "comment": "…" }],
    "source": "ia",
    "published": true,
    "gradedAt": "…"
  },
  "aiDraft": null
}
```

Estados (`status`): `entregada` (espera nota) → `calificada` (nota publicada) o `devuelta` (el
docente pide corregirla; el estudiante puede volver a entregar). El estado `pendiente` no se
guarda: es una tarea sin entrega. `late` es `true` si se entregó después de `dueAt`.

El estudiante recibe `grade: null` mientras la nota no esté publicada y nunca recibe `aiDraft`.

**Sugerencia de la IA** (`aiDraft`)

```json
{
  "score": 8,
  "criteria": [{ "criterion": "…", "points": 4, "score": 3, "comment": "…" }],
  "feedback": "…",
  "source": "claude | gemini | demo",
  "requiresReview": true
}
```

**Comentario**

```json
{
  "id": "uuid",
  "entregaId": "uuid",
  "authorName": "…",
  "authorRol": "docente",
  "body": "…",
  "createdAt": "…"
}
```

Solo se puede comentar cuando la calificación está publicada.

## Rutas de la API

| Método y ruta                          | Quién           | Uso                                                                                     |
| -------------------------------------- | --------------- | --------------------------------------------------------------------------------------- |
| `GET /api/materias`                    | con sesión      | Materias con contadores (ver abajo)                                                     |
| `POST /api/materias`                   | docente         | Crear materia `{ name, description, color }`                                            |
| `GET /api/materias/:id`                | con sesión      | `{ materia, materials }`                                                                |
| `GET /api/materias/:id/calificaciones` | docente         | Libro de calificaciones: estudiantes × tareas                                           |
| `GET /api/materials/:id/entregas`      | docente         | Entregas de una tarea                                                                   |
| `GET /api/materials/:id/mi-entrega`    | estudiante      | Su entrega o `null`                                                                     |
| `POST /api/materials/:id/entregas`     | estudiante      | Entregar o volver a entregar `{ text }`; con `?archivo=1` si el archivo se sube después |
| `GET /api/mis-entregas`                | estudiante      | Todas sus entregas                                                                      |
| `GET /api/entregas/:id`                | docente o dueño | Una entrega                                                                             |
| `PUT /api/entregas/:id/file`           | dueño           | Archivo en bruto, PDF o imagen de hasta 4 MB                                            |
| `GET /api/entregas/:id/file`           | docente o dueño | Descarga el archivo                                                                     |
| `POST /api/entregas/:id/sugerencia`    | docente         | Pide la nota a la IA y la guarda como `aiDraft`                                         |
| `PUT /api/entregas/:id/calificacion`   | docente         | `{ score, feedback, criteria, source, publish }`                                        |
| `POST /api/entregas/:id/devolver`      | docente         | `{ feedback }`: la devuelve para corregir                                               |
| `GET /api/entregas/:id/comentarios`    | docente o dueño | Hilo de comentarios                                                                     |
| `POST /api/entregas/:id/comentarios`   | docente o dueño | `{ body }`; solo con la nota publicada                                                  |

`GET /api/materias` añade a cada materia `materialCount` y `taskCount`; al docente,
`toGrade` (entregas sin nota publicada) y `average` (promedio sobre 10); al estudiante,
`pending` (tareas sin entregar o devueltas) y `nextDueAt`.

Los errores siguen el formato del resto de la API: `{ error: { code, message, field } }`.

## Rutas del frontend

| Hash                            | Página                               |
| ------------------------------- | ------------------------------------ |
| `#/materias`                    | Materias (docente y estudiante)      |
| `#/materia/<id>`                | Detalle de una materia               |
| `#/materia/<id>/calificaciones` | Libro de calificaciones (docente)    |
| `#/tarea/<id>`                  | Tarea: instrucciones, entrega y nota |
| `#/tarea/<id>/entregas`         | Entregas de la tarea (docente)       |
| `#/calificar/<entregaId>`       | Calificar una entrega (docente)      |
| `#/pendientes`                  | Lo que vence pronto (estudiante)     |

## Modo local

Sin Supabase, la API trata cada petición como docente. Para probar como estudiante, el
navegador envía la cuenta de ejemplo elegida en `X-Demo-User` (`id|rol|nombre`); la API solo lo
acepta en modo local. Con el interruptor «Datos de ejemplo» las páginas de tareas funcionan sin
servidor, con los datos de `src/data/course-demo.js` guardados en el navegador.
