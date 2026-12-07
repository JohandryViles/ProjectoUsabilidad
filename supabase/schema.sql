-- IncluAula IA · esquema de Supabase
-- Ejecutar completo en SQL Editor (o con la CLI). Es idempotente: se puede volver a ejecutar.
--
-- perfiles     → datos de cada cuenta (1 fila por usuario de auth.users).
-- transcripts  → transcripciones de clase (antes en server/data/db.json).
-- adaptations  → borrador y versión publicada de las adaptaciones de cada material.
-- materials    → materiales de clase que publican los docentes (y 4 de ejemplo).
-- storage «materiales» → archivos de esos materiales (PDF e imágenes, 4 MB máx.).
-- materias     → asignaturas que agrupan materiales y tareas.
-- entregas     → lo que entrega cada estudiante en una tarea, con su calificación.
-- comentarios  → conversación docente-estudiante sobre una entrega calificada.
-- storage «entregas» → archivos de las entregas (privado, solo por la API).
--
-- El servidor (server/) usa la service_role key y salta RLS. El navegador usa la
-- anon key y solo puede leer y editar su propio perfil, sin cambiar el rol.

-- ---------------------------------------------------------------------------
-- perfiles
-- ---------------------------------------------------------------------------
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null default '',
  rol text not null default 'estudiante' check (rol in ('estudiante', 'docente')),
  tipo_usuario text not null default 'con_discapacidad'
    check (tipo_usuario in ('con_discapacidad', 'profesional')),
  discapacidades text[] not null default '{}'
    check (discapacidades <@ array['visual', 'auditiva', 'cognitiva', 'motriz']::text[]),
  preferencias jsonb not null default '{}'::jsonb,
  consentimiento_datos boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.perfiles enable row level security;

drop policy if exists "perfiles: leer el propio" on public.perfiles;
create policy "perfiles: leer el propio" on public.perfiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "perfiles: editar el propio" on public.perfiles;
create policy "perfiles: editar el propio" on public.perfiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- El usuario solo puede editar estas columnas. «rol» y «tipo_usuario» quedan fuera: el
-- trigger de registro los fija según el tipo elegido, y el rol depende del tipo, así que
-- cambiar el tipo después daría acceso docente. (El revoke de la tabla también retira los
-- permisos por columna concedidos antes.)
revoke insert, update, delete on public.perfiles from anon, authenticated;
grant select on public.perfiles to authenticated;
grant update (nombre, discapacidades, preferencias, consentimiento_datos)
  on public.perfiles to authenticated;

create or replace function public.tocar_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists perfiles_updated_at on public.perfiles;
create trigger perfiles_updated_at before update on public.perfiles
  for each row execute function public.tocar_updated_at();

-- Al registrarse se crea el perfil con los datos enviados en
-- supabase.auth.signUp({ options: { data: { nombre, tipo_usuario, discapacidades,
-- consentimiento_datos } } }). Profesional recibe rol docente; el resto, estudiante.
create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.perfiles (id, nombre, rol, tipo_usuario, discapacidades, consentimiento_datos)
  values (
    new.id,
    coalesce(meta ->> 'nombre', ''),
    case when meta ->> 'tipo_usuario' = 'profesional' then 'docente' else 'estudiante' end,
    case when meta ->> 'tipo_usuario' = 'profesional' then 'profesional' else 'con_discapacidad' end,
    coalesce(
      array(
        select d from jsonb_array_elements_text(
          case when jsonb_typeof(meta -> 'discapacidades') = 'array'
               then meta -> 'discapacidades' else '[]'::jsonb end
        ) as d
        where d in ('visual', 'auditiva', 'cognitiva', 'motriz')
      ),
      '{}'
    ),
    coalesce((meta ->> 'consentimiento_datos')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- Reparación (idempotente). Las cuentas creadas antes de este trigger, o con su versión
-- anterior, se quedaron sin perfil o como «estudiante» aunque eligieran «Profesional /
-- docente». Sin perfil, la app las trata como estudiantes y no guarda sus preferencias.
insert into public.perfiles (id, nombre, rol, tipo_usuario, discapacidades, consentimiento_datos)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'nombre', ''),
  case when u.raw_user_meta_data ->> 'tipo_usuario' = 'profesional' then 'docente' else 'estudiante' end,
  case when u.raw_user_meta_data ->> 'tipo_usuario' = 'profesional' then 'profesional' else 'con_discapacidad' end,
  coalesce(
    array(
      select d from jsonb_array_elements_text(
        case when jsonb_typeof(u.raw_user_meta_data -> 'discapacidades') = 'array'
             then u.raw_user_meta_data -> 'discapacidades' else '[]'::jsonb end
      ) as d
      where d in ('visual', 'auditiva', 'cognitiva', 'motriz')
    ),
    '{}'
  ),
  coalesce((u.raw_user_meta_data ->> 'consentimiento_datos')::boolean, false)
from auth.users u
where not exists (select 1 from public.perfiles p where p.id = u.id)
on conflict (id) do nothing;

update public.perfiles set rol = 'docente'
where tipo_usuario = 'profesional' and rol <> 'docente';

-- ---------------------------------------------------------------------------
-- transcripts
-- ---------------------------------------------------------------------------
create table if not exists public.transcripts (
  id uuid primary key default gen_random_uuid(),
  title text,
  material_id text,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  segments jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transcripts_updated_at_idx on public.transcripts (updated_at desc);

drop trigger if exists transcripts_updated_at on public.transcripts;
create trigger transcripts_updated_at before update on public.transcripts
  for each row execute function public.tocar_updated_at();

-- ---------------------------------------------------------------------------
-- adaptations (una fila por material)
-- ---------------------------------------------------------------------------
create table if not exists public.adaptations (
  material_id text primary key,
  draft jsonb,
  published jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists adaptations_updated_at on public.adaptations;
create trigger adaptations_updated_at before update on public.adaptations
  for each row execute function public.tocar_updated_at();

-- ---------------------------------------------------------------------------
-- materials (los ids de los ejemplos coinciden con material_id de las tablas de
-- arriba; los nuevos reciben un uuid en texto)
-- ---------------------------------------------------------------------------
create table if not exists public.materials (
  id text primary key default gen_random_uuid()::text,
  title text not null check (char_length(title) between 3 and 120),
  subject text not null check (char_length(subject) between 2 and 80),
  kind text not null default 'Lectura' check (kind in ('Lectura', 'Video', 'Audio', 'Actividad')),
  description text not null default '',
  body text not null default '',
  video_url text not null default '',
  file_path text,
  file_type text check (file_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  file_name text,
  file_alt text not null default '',
  file_description text not null default '',
  is_example boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists materials_created_at_idx on public.materials (created_at desc);

drop trigger if exists materials_updated_at on public.materials;
create trigger materials_updated_at before update on public.materials
  for each row execute function public.tocar_updated_at();

-- Materiales de ejemplo (mismos datos que server/lib/seed-materials.js).
insert into public.materials (id, title, subject, kind, description, body, is_example, created_at)
values
  ('ecosistemas',
   E'Un mundo de ecosistemas',
   E'Ciencias naturales',
   'Lectura',
   E'Una introducción a los seres vivos y las relaciones que construyen con su entorno.',
   E'Un ecosistema es un lugar donde viven seres vivos que se relacionan entre sí y con su entorno. El entorno incluye el agua, el suelo, la luz y la temperatura.\n\nLas plantas producen su alimento con la luz del sol. Algunos animales comen plantas y otros comen a esos animales. Esa cadena se llama cadena alimentaria.\n\nCuando una parte del ecosistema cambia, por ejemplo si se seca un río, cambian también los seres vivos que dependen de ella.',
   true,
   '2026-11-01T12:00:00.000Z'),
  ('historias',
   E'Historias que nos conectan',
   E'Lengua y literatura',
   'Lectura',
   E'Un espacio para descubrir cómo las historias nos ayudan a entender otras perspectivas.',
   E'Una historia tiene personajes, un lugar y algo que les pasa. Al leerla o escucharla nos ponemos en el lugar de otra persona.\n\nEn esta clase leemos un relato corto y conversamos sobre qué sintió cada personaje y por qué actuó así.',
   true,
   '2026-11-01T12:00:00.000Z'),
  ('geometria',
   E'La geometría a tu alrededor',
   E'Matemáticas',
   'Actividad',
   E'Formas y patrones que podemos reconocer en los objetos de la vida cotidiana.',
   E'Busca en tu casa o en el aula tres objetos con forma de círculo, tres con forma de cuadrado y tres con forma de triángulo.\n\nAnota cuántos lados y cuántas esquinas tiene cada forma. El círculo no tiene lados rectos ni esquinas.\n\nAl final, dibuja un patrón que repita dos de esas formas.',
   true,
   '2026-11-01T12:00:00.000Z'),
  ('comunidad',
   E'Construimos comunidad',
   E'Estudios sociales',
   'Lectura',
   E'Ideas para reconocer nuestras diferencias y construir espacios donde todas las personas participen.',
   E'Una comunidad es un grupo de personas que comparten un lugar o un objetivo, como el barrio, la escuela o un equipo.\n\nEn una comunidad cada persona aporta algo distinto. Para que todas participen hay que escuchar, turnarse para hablar y adaptar las actividades cuando alguien lo necesita.',
   true,
   '2026-11-01T12:00:00.000Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- RLS de transcripts, adaptations y materials
-- ---------------------------------------------------------------------------
-- El acceso normal pasa por la API (service_role). Desde el navegador solo los
-- docentes pueden leer y escribir directamente; el resto no ve nada (los
-- estudiantes reciben la versión publicada a través de la API).
alter table public.transcripts enable row level security;
alter table public.adaptations enable row level security;
alter table public.materials enable row level security;

create or replace function public.es_docente()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles where id = (select auth.uid()) and rol = 'docente'
  );
$$;

revoke execute on function public.es_docente() from anon;

drop policy if exists "transcripts: docentes" on public.transcripts;
create policy "transcripts: docentes" on public.transcripts
  for all to authenticated
  using ((select public.es_docente()))
  with check ((select public.es_docente()));

drop policy if exists "adaptations: docentes" on public.adaptations;
create policy "adaptations: docentes" on public.adaptations
  for all to authenticated
  using ((select public.es_docente()))
  with check ((select public.es_docente()));

drop policy if exists "materials: docentes" on public.materials;
create policy "materials: docentes" on public.materials
  for all to authenticated
  using ((select public.es_docente()))
  with check ((select public.es_docente()));

-- ---------------------------------------------------------------------------
-- Storage: bucket público «materiales»
-- ---------------------------------------------------------------------------
-- La API sube y borra con la service_role key. El bucket es público para que el
-- navegador muestre el PDF o la imagen sin pasar por la función de Vercel; las rutas
-- llevan un uuid. Guarda solo contenido del curso, sin datos personales.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'materiales',
  'materiales',
  true,
  4194304,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ===========================================================================
-- Tareas, entregas y calificaciones
-- ===========================================================================
-- Una tarea es un material de tipo «Actividad» con accepts_submissions = true.
-- La calificación vive en la propia entrega: el docente guarda un borrador
-- (grade_published = false) y el estudiante solo la ve cuando la publica.

-- ---------------------------------------------------------------------------
-- materias
-- ---------------------------------------------------------------------------
create table if not exists public.materias (
  id text primary key default gen_random_uuid()::text,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 400),
  color text not null default 'azul'
    check (color in ('azul', 'verde', 'ambar', 'violeta', 'rojo')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists materias_name_idx on public.materias (lower(name));

-- Materias de ejemplo (mismos datos que SEED_MATERIAS en server/lib/seed-materials.js).
insert into public.materias (id, name, description, color, created_at)
values
  ('ciencias-naturales', 'Ciencias naturales',
   'Seres vivos, ecosistemas y el mundo que nos rodea.', 'verde', '2026-11-01T12:00:00.000Z'),
  ('lengua-literatura', 'Lengua y literatura',
   'Lectura, escritura y las historias que compartimos.', 'violeta', '2026-11-01T12:00:00.000Z'),
  ('matematicas', 'Matemáticas',
   'Números, formas y patrones de la vida cotidiana.', 'azul', '2026-11-01T12:00:00.000Z'),
  ('estudios-sociales', 'Estudios sociales',
   'Comunidad, convivencia y participación.', 'ambar', '2026-11-01T12:00:00.000Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Campos de tarea en materials
-- ---------------------------------------------------------------------------
alter table public.materials
  add column if not exists materia_id text references public.materias (id) on delete set null,
  add column if not exists due_at timestamptz,
  add column if not exists max_points numeric(6, 2) not null default 10,
  add column if not exists rubric jsonb not null default '[]'::jsonb,
  add column if not exists accepts_submissions boolean not null default false,
  add column if not exists grading_mode text not null default 'manual';

alter table public.materials drop constraint if exists materials_max_points_check;
alter table public.materials add constraint materials_max_points_check
  check (max_points > 0 and max_points <= 1000);
alter table public.materials drop constraint if exists materials_grading_mode_check;
alter table public.materials add constraint materials_grading_mode_check
  check (grading_mode in ('manual', 'ia'));
alter table public.materials drop constraint if exists materials_rubric_check;
alter table public.materials add constraint materials_rubric_check
  check (jsonb_typeof(rubric) = 'array');

create index if not exists materials_materia_idx on public.materials (materia_id);

-- Los ejemplos de antes se asignan a su materia (solo si nadie los cambió).
update public.materials m set materia_id = x.materia_id
from (values
  ('ecosistemas', 'ciencias-naturales'),
  ('historias', 'lengua-literatura'),
  ('geometria', 'matematicas'),
  ('comunidad', 'estudios-sociales')
) as x (id, materia_id)
where m.id = x.id and m.materia_id is null;

update public.materials set
  due_at = '2027-01-15T23:59:00.000Z',
  max_points = 10,
  rubric = '[{"criterion":"Encuentra tres objetos de cada forma","points":4},{"criterion":"Cuenta bien los lados y las esquinas","points":4},{"criterion":"Dibuja un patrón con dos formas","points":2}]'::jsonb,
  accepts_submissions = true,
  grading_mode = 'ia'
where id = 'geometria' and accepts_submissions = false;

-- Tareas de ejemplo nuevas.
insert into public.materials (id, title, subject, kind, description, body, is_example, created_at,
  materia_id, due_at, max_points, rubric, accepts_submissions, grading_mode)
values
  ('otro-final',
   E'Escribe otro final',
   E'Lengua y literatura',
   'Actividad',
   E'Imagina un final distinto para el relato que leímos en clase.',
   E'Piensa en el relato que leímos en clase. Escribe un final diferente en 5 a 10 frases.\n\nCuenta qué hace el personaje principal y cómo se siente. Usa al menos dos palabras que describan emociones.',
   true,
   '2026-11-01T12:00:00.000Z',
   'lengua-literatura',
   '2027-01-22T23:59:00.000Z',
   10,
   '[{"criterion":"El final tiene entre 5 y 10 frases","points":3},{"criterion":"Cuenta qué hace el personaje y cómo se siente","points":4},{"criterion":"Usa al menos dos palabras de emociones","points":3}]'::jsonb,
   true,
   'manual'),
  ('mapa-barrio',
   E'El mapa de mi barrio',
   E'Estudios sociales',
   'Actividad',
   E'Reconoce los lugares de tu comunidad y quién trabaja en ellos.',
   E'Nombra tres lugares de tu barrio donde las personas se ayudan, por ejemplo una tienda, un parque o un centro de salud.\n\nPara cada lugar, escribe quién trabaja allí y cómo ayuda a la comunidad. Puedes adjuntar una foto de un dibujo o un mapa.',
   true,
   '2026-11-01T12:00:00.000Z',
   'estudios-sociales',
   '2026-12-11T23:59:00.000Z',
   10,
   '[{"criterion":"Nombra tres lugares del barrio","points":3},{"criterion":"Explica quién trabaja en cada lugar","points":4},{"criterion":"Cuenta cómo ayuda cada lugar a la comunidad","points":3}]'::jsonb,
   true,
   'ia')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Tipo «Audio» y ejemplos de video y audio
-- ---------------------------------------------------------------------------
-- Un audio guarda su enlace en video_url (un MP3 del propio sitio, /media/…, o uno
-- externo) y su transcripción en body.
alter table public.materials drop constraint if exists materials_kind_check;
alter table public.materials add constraint materials_kind_check
  check (kind in ('Lectura', 'Video', 'Audio', 'Actividad'));

-- Ejemplos nuevos (mismos datos que server/lib/seed-materials.js).
insert into public.materials (id, title, subject, kind, description, body, video_url,
  is_example, created_at, materia_id)
values
  ('video-ecosistemas',
   E'Video: los tipos de ecosistemas',
   E'Ciencias naturales',
   'Video',
   E'Un video corto que explica qué es un ecosistema y cuáles son sus tipos.',
   E'Antes de ver el video, piensa en un lugar que conozcas donde vivan plantas y animales: un parque, un río o el mar.\n\nMientras lo ves, fíjate en dos preguntas: qué seres vivos aparecen en cada ecosistema y qué parte del entorno necesitan, como el agua, el suelo o la luz.\n\nAl terminar, escribe el nombre de un ecosistema terrestre y de uno acuático, y un animal que viva en cada uno.\n\nVideo: «¿Qué son los ecosistemas? Tipos de ecosistemas para niños», de Smile and Learn - Español, publicado en YouTube.',
   E'https://www.youtube.com/watch?v=usDVb2JWhHo',
   true,
   '2026-11-01T12:00:00.000Z',
   'ciencias-naturales'),
  ('video-formas',
   E'Video: las formas geométricas',
   E'Matemáticas',
   'Video',
   E'Las formas geométricas básicas, cada una con su nombre. Ideal antes de la actividad «La geometría a tu alrededor».',
   E'En este video aparecen las formas geométricas básicas, cada una con su nombre.\n\nRepite en voz alta el nombre de cada forma cuando la veas. Puedes pausar el video las veces que quieras.\n\nDespués, busca en tu casa o en el aula un objeto con forma de círculo, otro con forma de cuadrado y otro con forma de triángulo.\n\nVideo: «Las formas geométricas para niños», de Smile and Learn - Español, publicado en YouTube.',
   E'https://www.youtube.com/watch?v=vPmjzqJOJEY',
   true,
   '2026-11-01T12:00:00.000Z',
   'matematicas'),
  ('video-convivencia',
   E'Video: convivir con respeto',
   E'Estudios sociales',
   'Video',
   E'Respeto, amabilidad, responsabilidad y cómo resolver un conflicto hablando. Para comentar en clase.',
   E'Convivir es compartir un lugar con otras personas, como el aula, la casa o el barrio. Para convivir bien ayudan el respeto, la amabilidad y la responsabilidad.\n\nMientras ves el video, anota un ejemplo de algo amable que alguien hace por otra persona.\n\nPara comentar en clase: ¿qué puedes hacer cuando no estás de acuerdo con un compañero? Piensa en una forma de resolverlo hablando.\n\nVideo: «Convivencia para niños», de Smile and Learn - Español, publicado en YouTube.',
   E'https://www.youtube.com/watch?v=ZjZHxOEv1p8',
   true,
   '2026-11-01T12:00:00.000Z',
   'estudios-sociales'),
  ('audio-fabula-zorra',
   E'Audio: la zorra y las uvas',
   E'Lengua y literatura',
   'Audio',
   E'Una fábula de Esopo leída en voz alta. Dura menos de un minuto y tiene el texto completo debajo.',
   E'Escucha la fábula una vez completa. Después, léela en el texto de abajo mientras la escuchas otra vez.\n\nLa fábula: una zorra hambrienta vio unos racimos de uvas que colgaban de una parra y quiso alcanzarlos con la boca. Saltó y saltó, pero no pudo llegar. Entonces se alejó diciendo: «¡Bah! Ni me gustan: están verdes».\n\nLa lectura del audio puede cambiar algunas palabras, pero cuenta la misma historia.\n\nPara pensar: ¿por qué dice la zorra que las uvas están verdes? ¿Te ha pasado algo parecido cuando algo no te salió?\n\nAudio: «La zorra y los racimos de uvas», Fábulas de Esopo, vol. 1, leída por Paulino para LibriVox. Dominio público.',
   E'/media/fabula-la-zorra-y-las-uvas.mp3',
   true,
   '2026-11-01T12:00:00.000Z',
   'lengua-literatura'),
  ('audio-canto-mirlo',
   E'Audio: el canto del mirlo',
   E'Ciencias naturales',
   'Audio',
   E'Un minuto del canto de un mirlo grabado al aire libre. Para escuchar con atención y describir lo que se oye.',
   E'Qué se oye: el canto de un mirlo común, un pájaro de plumas oscuras que vive en parques, jardines y bosques. Son silbidos suaves y variados, con pausas cortas entre una frase y la siguiente. Al fondo se oye el ambiente del exterior.\n\nLos pájaros cantan para avisar a otros de que ese lugar es su territorio y para encontrar pareja. Cada especie tiene un canto distinto, por eso se pueden reconocer sin verlas.\n\nActividad: escucha el audio con los ojos cerrados. Después, describe el canto con tres palabras, por ejemplo agudo, largo o alegre.\n\nAudio: «Common Blackbird song (Turdus merula)», grabado por Diana Tudor, en Wikimedia Commons. Licencia CC BY 4.0.',
   E'/media/canto-del-mirlo.mp3',
   true,
   '2026-11-01T12:00:00.000Z',
   'ciencias-naturales')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- entregas (una por estudiante y tarea; se reemplaza al volver a entregar)
-- ---------------------------------------------------------------------------
create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  material_id text not null references public.materials (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  student_name text not null default '',
  body text not null default '' check (char_length(body) <= 20000),
  file_path text,
  file_type text check (file_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  file_name text,
  status text not null default 'entregada'
    check (status in ('entregada', 'calificada', 'devuelta')),
  submitted_at timestamptz not null default now(),
  score numeric(6, 2) check (score is null or score >= 0),
  feedback text not null default '' check (char_length(feedback) <= 4000),
  criteria jsonb not null default '[]'::jsonb,
  grade_source text check (grade_source in ('manual', 'ia')),
  grade_published boolean not null default false,
  graded_at timestamptz,
  graded_by uuid references auth.users (id) on delete set null,
  ai_draft jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (material_id, student_id)
);

create index if not exists entregas_student_idx on public.entregas (student_id);

drop trigger if exists entregas_updated_at on public.entregas;
create trigger entregas_updated_at before update on public.entregas
  for each row execute function public.tocar_updated_at();

-- ---------------------------------------------------------------------------
-- comentarios
-- ---------------------------------------------------------------------------
create table if not exists public.comentarios (
  id uuid primary key default gen_random_uuid(),
  entrega_id uuid not null references public.entregas (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  author_name text not null default '',
  author_rol text not null check (author_rol in ('estudiante', 'docente')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists comentarios_entrega_idx on public.comentarios (entrega_id, created_at);

-- ---------------------------------------------------------------------------
-- RLS de materias, entregas y comentarios
-- ---------------------------------------------------------------------------
-- La app usa la API (service_role). Desde el navegador:
-- - materias: cualquiera con sesión lee; solo docentes escriben;
-- - entregas: el docente ve todas; el estudiante solo las suyas y sin las columnas
--   de la calificación (la API se la da cuando está publicada);
-- - comentarios: el docente y el dueño de la entrega los leen. Nadie escribe directo.
alter table public.materias enable row level security;
alter table public.entregas enable row level security;
alter table public.comentarios enable row level security;

drop policy if exists "materias: leer con sesión" on public.materias;
create policy "materias: leer con sesión" on public.materias
  for select to authenticated using (true);

drop policy if exists "materias: docentes escriben" on public.materias;
create policy "materias: docentes escriben" on public.materias
  for all to authenticated
  using ((select public.es_docente()))
  with check ((select public.es_docente()));

drop policy if exists "entregas: docentes o dueño" on public.entregas;
create policy "entregas: docentes o dueño" on public.entregas
  for select to authenticated
  using ((select public.es_docente()) or student_id = (select auth.uid()));

revoke all on public.entregas from anon, authenticated;
grant select (id, material_id, student_id, student_name, body, file_name, status,
  submitted_at, grade_published, created_at, updated_at)
  on public.entregas to authenticated;

drop policy if exists "comentarios: docentes o dueño" on public.comentarios;
create policy "comentarios: docentes o dueño" on public.comentarios
  for select to authenticated
  using (
    (select public.es_docente())
    or exists (
      select 1 from public.entregas e
      where e.id = entrega_id and e.student_id = (select auth.uid())
    )
  );

revoke insert, update, delete on public.comentarios from anon, authenticated;
grant select on public.comentarios to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: bucket privado «entregas»
-- ---------------------------------------------------------------------------
-- Son trabajos de estudiantes: el bucket no es público y la API los sirve solo al
-- docente y al dueño de la entrega.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'entregas',
  'entregas',
  false,
  4194304,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
