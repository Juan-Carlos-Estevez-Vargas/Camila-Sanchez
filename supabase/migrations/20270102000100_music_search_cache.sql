-- =============================================================================
-- Resultados guardados del buscador de canciones (Edge Function music-search).
--
-- La cuota gratuita de YouTube da unas 100 búsquedas al día para toda la app;
-- al acabarse, el buscador cae a las vistas previas de 30 s de iTunes. Para que
-- rinda, la función guarda 7 días lo que YouTube devolvió para cada búsqueda y
-- no vuelve a gastar cuota si alguien la repite.
--
-- Privacidad: la búsqueda se guarda como SHA-256 del texto en minúsculas (el
-- texto no) y sin decir quién buscó. Sin políticas: desde el navegador no se
-- lee ni se escribe nada; sólo la función con la clave de servicio.
-- =============================================================================

create table public.music_search_cache (
  query_hash  text primary key check (query_hash ~ '^[0-9a-f]{64}$'),
  tracks      jsonb not null check (jsonb_typeof(tracks) = 'array'),
  created_at  timestamptz not null default now()
);

create index music_search_cache_created_idx on public.music_search_cache (created_at);

alter table public.music_search_cache enable row level security;
revoke all on public.music_search_cache from anon, authenticated;

-- Verificación en dos pasos (migración 024): como toda tabla con RLS.
create policy "dos pasos: falta el código" on public.music_search_cache
  as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());

comment on table public.music_search_cache is
  'Resultados de YouTube por búsqueda (SHA-256, sin texto ni persona), 7 días, para ahorrar cuota. Sólo la Edge Function music-search.';

-- Limpieza: lo de más de 7 días se borra solo al guardar algo nuevo.
create or replace function public.music_search_cache_prune()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.music_search_cache where created_at < now() - interval '7 days';
  return null;
end;
$$;

revoke execute on function public.music_search_cache_prune() from public, anon, authenticated;

create trigger music_search_cache_prune after insert on public.music_search_cache
  for each statement execute function public.music_search_cache_prune();
