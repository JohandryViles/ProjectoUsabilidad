-- IncluAula IA · esquema de Supabase
-- Ejecutar completo en SQL Editor (o con la CLI). Es idempotente: se puede volver a ejecutar.
--
-- perfiles     → datos de cada cuenta (1 fila por usuario de auth.users).
-- transcripts  → transcripciones de clase (antes en server/data/db.json).
-- adaptations  → borrador y versión publicada de las adaptaciones de cada material.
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
-- RLS de transcripts y adaptations
-- ---------------------------------------------------------------------------
-- El acceso normal pasa por la API (service_role). Desde el navegador solo los
-- docentes pueden leer y escribir directamente; el resto no ve nada (los
-- estudiantes reciben la versión publicada a través de la API).
alter table public.transcripts enable row level security;
alter table public.adaptations enable row level security;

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
