-- =============================================================================
-- Playlists propias del reproductor de música (el ícono ♪ de la portada).
--
-- Cada persona arma sus playlists con canciones que busca (YouTube o la vista
-- previa de 30 segundos de iTunes) o con enlaces que pega (YouTube, Spotify u
-- otro). Son privadas: sólo las ve y las cambia quien las creó. Se usan con el
-- mismo permiso que la playlist de las dedicatorias (dedications.use).
--
-- source dice cómo suena:
--   youtube / spotify → url de ese servicio (se incrusta su reproductor)
--   preview           → vista previa de iTunes (audio-ssl.itunes.apple.com)
--   link              → cualquier otro enlace https (se abre aparte)
-- =============================================================================

create table public.music_playlists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  emoji       text not null default '🎧' check (char_length(emoji) between 1 and 16),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index music_playlists_owner_idx on public.music_playlists (owner_id, created_at desc);

create table public.music_playlist_songs (
  id            uuid primary key default gen_random_uuid(),
  playlist_id   uuid not null references public.music_playlists (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 200),
  artist        text not null default '' check (char_length(artist) <= 200),
  source        text not null check (source in ('youtube', 'spotify', 'preview', 'link')),
  url           text not null check (char_length(url) <= 500 and url ~ '^https://[^\s/@]+\.[^\s]*$' and url !~ '[[:cntrl:]]'),
  -- Carátula: sólo de los servidores de imágenes de YouTube o de Apple.
  artwork_url   text check (artwork_url is null or (char_length(artwork_url) <= 500
                  and artwork_url ~ '^https://(i\.ytimg\.com|is[0-9]+-ssl\.mzstatic\.com)/[^\s]*$')),
  duration_sec  integer check (duration_sec is null or duration_sec between 0 and 86400),
  position      double precision not null default extract(epoch from clock_timestamp()),
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  constraint music_playlist_songs_source check (
    case source
      when 'youtube' then url ~ '^https://(www\.|m\.|music\.)?(youtube\.com|youtu\.be)/'
      when 'spotify' then url ~ '^https://open\.spotify\.com/'
      when 'preview' then url ~ '^https://audio-ssl\.itunes\.apple\.com/'
      else true
    end
  )
);

create index music_playlist_songs_playlist_idx on public.music_playlist_songs (playlist_id, position);
create index music_playlist_songs_creator_idx on public.music_playlist_songs (created_by, created_at desc);

-- ¿La playlist es de quien tiene la sesión (y puede usar música)?
create or replace function public.is_my_playlist(p_playlist uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_permission('dedications.use')
     and exists (select 1 from public.music_playlists p where p.id = p_playlist and p.owner_id = auth.uid());
$$;

revoke execute on function public.is_my_playlist(uuid) from public, anon;
grant execute on function public.is_my_playlist(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Reglas: la dueña la pone la base, hasta 50 playlists y 200 canciones cada una.
-- -----------------------------------------------------------------------------

create or replace function public.guard_music_playlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.owner_id := auth.uid();
    end if;
    if (select count(*) from public.music_playlists where owner_id = new.owner_id) >= 50 then
      raise exception 'Máximo 50 playlists.' using errcode = 'P0001';
    end if;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger music_playlists_guard before insert or update on public.music_playlists
  for each row execute function public.guard_music_playlist();
create trigger music_playlists_immutable before update on public.music_playlists
  for each row execute function public.guard_immutable_columns('id', 'owner_id', 'created_at');
create trigger music_playlists_rate_limit before insert on public.music_playlists
  for each row execute function public.enforce_rate_limit('owner_id', '30', '1 hour');

create or replace function public.guard_music_playlist_song()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.music_playlist_songs where playlist_id = new.playlist_id) >= 200 then
    raise exception 'Máximo 200 canciones por playlist.' using errcode = 'P0001';
  end if;
  -- Al sumar una canción, la playlist queda como «cambiada hace poco».
  update public.music_playlists set updated_at = now() where id = new.playlist_id;
  return new;
end;
$$;

create trigger music_playlist_songs_guard before insert on public.music_playlist_songs
  for each row execute function public.guard_music_playlist_song();
create trigger music_playlist_songs_stamp_author before insert on public.music_playlist_songs
  for each row execute function public.stamp_created_by();
create trigger music_playlist_songs_immutable before update on public.music_playlist_songs
  for each row execute function public.guard_immutable_columns('id', 'playlist_id', 'source', 'url', 'created_by', 'created_at');
create trigger music_playlist_songs_rate_limit before insert on public.music_playlist_songs
  for each row execute function public.enforce_rate_limit('created_by', '300', '10 minutes');

-- Reordenar las canciones de una playlist en una sola llamada.
create or replace function public.reorder_music_playlist(p_playlist uuid, p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_my_playlist(p_playlist) then
    raise exception 'Esa playlist no es tuya.' using errcode = '42501';
  end if;
  update public.music_playlist_songs s
     set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord)
   where s.id = o.id and s.playlist_id = p_playlist;
end;
$$;

revoke execute on function public.reorder_music_playlist(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_music_playlist(uuid, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- RLS: cada quien sólo ve y toca las suyas.
-- -----------------------------------------------------------------------------
alter table public.music_playlists enable row level security;
alter table public.music_playlist_songs enable row level security;

create policy "music_playlists: ver las mías" on public.music_playlists
  for select to authenticated
  using (public.has_permission('dedications.use') and owner_id = auth.uid());
create policy "music_playlists: crear" on public.music_playlists
  for insert to authenticated
  with check (public.has_permission('dedications.use') and owner_id = auth.uid());
create policy "music_playlists: cambiar las mías" on public.music_playlists
  for update to authenticated
  using (public.has_permission('dedications.use') and owner_id = auth.uid())
  with check (public.has_permission('dedications.use') and owner_id = auth.uid());
create policy "music_playlists: borrar las mías" on public.music_playlists
  for delete to authenticated
  using (public.has_permission('dedications.use') and owner_id = auth.uid());

create policy "music_playlist_songs: ver" on public.music_playlist_songs
  for select to authenticated using (public.is_my_playlist(playlist_id));
create policy "music_playlist_songs: agregar" on public.music_playlist_songs
  for insert to authenticated with check (public.is_my_playlist(playlist_id));
create policy "music_playlist_songs: cambiar" on public.music_playlist_songs
  for update to authenticated
  using (public.is_my_playlist(playlist_id))
  with check (public.is_my_playlist(playlist_id));
create policy "music_playlist_songs: borrar" on public.music_playlist_songs
  for delete to authenticated using (public.is_my_playlist(playlist_id));

-- Verificación en dos pasos (migración 024): sin el código no se ve nada.
create policy "dos pasos: falta el código" on public.music_playlists
  as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());
create policy "dos pasos: falta el código" on public.music_playlist_songs
  as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());

-- Sin auditoría a propósito: las playlists son privadas y la auditoría la lee
-- quien administra.

-- Realtime: si la arma en el celular, se ve al momento en el computador.
alter publication supabase_realtime add table
  public.music_playlists,
  public.music_playlist_songs;
