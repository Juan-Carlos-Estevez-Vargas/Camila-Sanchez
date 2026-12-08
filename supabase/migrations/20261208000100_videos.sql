-- =============================================================================
-- Videos en el álbum, el chat, las tareas y las dedicatorias.
--
-- La app los optimiza en el navegador antes de subirlos (720p, máx. 30 fps,
-- MP4 H.264/AAC o WebM, sin metadatos) y saca una portada .webp que hace de
-- miniatura. Un video se reconoce por su ruta: <id>.mp4 / <id>.webm, con la
-- portada en <id>.thumb.webp. No hace falta otra columna.
--
--   - Los buckets aceptan video/mp4 y video/webm, hasta 50 MB (el máximo del
--     plan gratuito de Supabase; la app los deja en 45 MB o menos).
--   - Las rutas de las fotos de tareas, dedicatorias y del chat aceptan .mp4
--     y .webm (las miniaturas siguen siendo imágenes).
--   - El aviso de un mensaje con video dice «🎥 Video» en vez de «📷 Foto».
-- =============================================================================

update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array(
         select distinct unnest(coalesce(allowed_mime_types, array[]::text[]) || array['video/mp4', 'video/webm'])
       )
 where id in ('photos', 'chat-media', 'list-media', 'dedication-media');

alter table public.todo_item_images drop constraint if exists todo_item_images_path_check;
alter table public.todo_item_images
  add constraint todo_item_images_path_check
  check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|mp4|webm)$');

alter table public.dedication_photos drop constraint if exists dedication_photos_path_check;
alter table public.dedication_photos
  add constraint dedication_photos_path_check
  check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|mp4|webm)$');

alter table public.chat_messages drop constraint if exists chat_messages_image_path_check;
alter table public.chat_messages
  add constraint chat_messages_image_path_check
  check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|mp4|webm)$');

-- El aviso del chat: «🎥 Video» cuando el adjunto es un video.
create or replace function public.notify_new_chat_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_title text;
  v_preview text;
  v_link text := '/chat/' || new.conversation_id::text;
  v_conversation public.chat_conversations;
begin
  select coalesce(nullif(display_name, ''), 'Alguien') into v_name from public.profiles where id = new.sender_id;
  v_name := coalesce(v_name, 'Alguien');
  select * into v_conversation from public.chat_conversations where id = new.conversation_id;
  v_title := case when v_conversation.kind = 'group' and v_conversation.title <> ''
    then v_name || ' en ' || v_conversation.title || ' 💬'
    else v_name || ' te escribió 💬' end;
  v_preview := left(case new.kind
    when 'image' then (case when new.image_path ~ '\.(mp4|webm)$' then '🎥 Video' else '📷 Foto' end) || coalesce(nullif(': ' || btrim(new.body), ': '), '')
    when 'sticker' then '✨ Sticker'
    else new.body
  end, 140);

  with recipients as (
    select cp.user_id as id
      from public.chat_participants cp
     where cp.conversation_id = new.conversation_id
       and cp.user_id <> new.sender_id
       and not cp.muted
       and public.user_can_chat(cp.user_id)
       and not public.chat_is_blocked(cp.user_id, new.sender_id)
  ), updated as (
    update public.notifications n
       set title = v_title, body = v_preview, created_at = now()
      from recipients r
     where n.user_id = r.id and n.kind = 'chat' and n.read_at is null and n.link = v_link
    returning n.user_id
  )
  insert into public.notifications (user_id, kind, title, body, link)
  select r.id, 'chat', v_title, v_preview, v_link
    from recipients r
   where r.id not in (select user_id from updated);
  return new;
end;
$$;

-- Bandeja: el último mensaje lleva también la ruta del archivo, para que la
-- vista previa diga «🎥 Video» o «📷 Foto».
create or replace function public.chat_inbox()
returns table (
  conversation_id uuid, kind text, title text, created_at timestamptz, last_message_at timestamptz,
  participant_ids uuid[], pinned_at timestamptz, archived_at timestamptz, muted boolean,
  last_read_at timestamptz, unread integer, last_message jsonb
)
language sql
stable
set search_path = public
as $$
  select c.id, c.kind, c.title, c.created_at, c.last_message_at,
         array(select p.user_id from public.chat_participants p where p.conversation_id = c.id order by p.joined_at, p.user_id),
         me.pinned_at, me.archived_at, me.muted, me.last_read_at,
         (select count(*)::int from public.chat_messages m
           where m.conversation_id = c.id and m.sender_id <> me.user_id and m.deleted_at is null
             and m.created_at > coalesce(me.last_read_at, '-infinity'::timestamptz)),
         (select to_jsonb(x) from (
            select m.id, m.sender_id, m.kind, m.body, m.sticker, m.image_path, m.created_at, m.deleted_at
              from public.chat_messages m
             where m.conversation_id = c.id
             order by m.created_at desc
             limit 1) x)
    from public.chat_participants me
    join public.chat_conversations c on c.id = me.conversation_id
   where me.user_id = auth.uid() and public.has_permission('chat.use');
$$;
