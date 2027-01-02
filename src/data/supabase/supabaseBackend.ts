import { FunctionsHttpError } from "@supabase/supabase-js";
import { AppError, fromServer } from "@/core/errors";
import type {
  ActivityRepository, AuthGateway, Backend, ContentRepository, DedicationInput, DedicationsRepository, InvitationRepository, LegalRepository, ListsRepository, MessagingRepository, MusicRepository, PhotoRepository,
  PushRepository, RealtimeChange, RealtimeGateway, RealtimeTable, UserRepository,
} from "@/data/ports";
import { clearPrivateCaches, readCache, writeCache } from "@/data/localCache";
import { setRememberSession } from "@/data/sessionPersistence";
import { expiryFromNow, generateInviteToken, hashInviteToken } from "@/domain/invitations";
import { nextDueOf, progressOf } from "@/domain/lists";
import { bySongPosition, parseSongLink, AUDIO_TYPES, type AudioExtension } from "@/domain/songs";
import { sanitizeColors } from "@/domain/palettes";
import { normalizeQuery, sanitizeTrack, sortPlaylists } from "@/domain/music";
import { isSurpriseFor } from "@/domain/surprises";
import { RECOVERY_PATH } from "@/domain/recovery";
import { normalizeCode } from "@/domain/totp";
import { summarizeActivity } from "@/domain/activity";
import { DEFAULT_TITLE } from "@/core/seo";
import type { DedicationPhoto, InvitableRole, Photo, PhotoUrls, SessionUser, Uuid } from "@/domain/types";
import { getSupabase, unwrap, type Row } from "./client";
import * as map from "./mappers";

const PHOTO_BUCKET = "photos";
const CHAT_BUCKET = "chat-media";
const LIST_BUCKET = "list-media";
const AVATAR_BUCKET = "avatars";
const DEDICATION_BUCKET = "dedication-media";
/** Las URLs firmadas duran 1 h; se cachean 50 min para reutilizarlas. */
const SIGNED_URL_TTL_S = 3600;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;

/**
 * Las URLs firmadas se guardan también en el navegador: al volver a abrir la
 * app las fotos se piden con la misma URL, el navegador las sirve de su caché
 * y no hace falta esperar a Supabase para firmarlas otra vez.
 *
 * Las vencidas se conservan unos días más: el service worker guarda las fotos
 * por ruta (sin el token), así que con una URL vieja la foto igual sale del
 * dispositivo al instante mientras se firman las nuevas (ver `cachedUrls`).
 */
type SignedEntry = { url: string; expires: number };
const SIGNED_URLS_KEY = "signed-urls";
const STALE_SIGNED_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const keepSigned = (entry: SignedEntry, now: number) => entry.expires + STALE_SIGNED_KEEP_MS > now;
const signedUrlCache = new Map<string, SignedEntry>(
  Object.entries(readCache<Record<string, SignedEntry>>(SIGNED_URLS_KEY) ?? {}).filter(([, e]) => keepSigned(e, Date.now())),
);

function rememberSigned(entries: Array<[string, SignedEntry]>) {
  for (const [key, entry] of entries) signedUrlCache.set(key, entry);
  const now = Date.now();
  for (const [key, entry] of signedUrlCache) if (!keepSigned(entry, now)) signedUrlCache.delete(key);
  writeCache(SIGNED_URLS_KEY, Object.fromEntries(signedUrlCache));
}

/** Sólo con el service worker al mando una URL vencida sirve (sale de su caché). */
const mediaServedOffline = () => typeof navigator !== "undefined" && !!navigator.serviceWorker?.controller;

/** URLs de las fotos con lo que ya hay firmado; `stale` acepta las vencidas. */
function photoUrlsFromCache(list: Photo[], stale: boolean): Map<Uuid, PhotoUrls> {
  const now = Date.now();
  const usable = (path: string | null) => {
    const entry = path ? signedUrlCache.get(path) : undefined;
    return entry && (stale || entry.expires > now) ? entry.url : undefined;
  };
  const result = new Map<Uuid, PhotoUrls>();
  for (const p of list) {
    if (p.externalUrl) {
      result.set(p.id, { full: p.externalUrl, thumb: p.externalUrl });
    } else if (p.storagePath) {
      const full = usable(p.storagePath);
      const thumb = usable(p.thumbPath) || full;
      if (full && thumb) result.set(p.id, { full, thumb });
    }
  }
  return result;
}

/** Firmas en curso: el arranque y la recarga piden las mismas a la vez. */
const signingPhotos = new Map<string, Promise<void>>();

const sb = () => getSupabase();

const toSessionUser = (user: { id: string; email?: string | undefined } | null | undefined): SessionUser | null =>
  user ? { id: user.id, email: user.email ?? "" } : null;

const redirectTo = (path: string) => `${window.location.origin}${path}`;

const auth: AuthGateway = {
  async getSession() {
    const { data } = await sb().auth.getSession();
    if (!data.session) return null;
    // La sesión guardada se confirma con el servidor: si la revocaron (cerrar
    // sesión en todos los dispositivos, cuenta desactivada) se descarta aquí.
    const { data: verified, error } = await sb().auth.getUser();
    if (error && error.status && error.status >= 400 && error.status < 500) {
      await sb().auth.signOut({ scope: "local" });
      signedUrlCache.clear();
      await clearPrivateCaches();
      return null;
    }
    return toSessionUser(verified.user ?? data.session.user);
  },
  onChange(listener) {
    const { data } = sb().auth.onAuthStateChange((_event, session) => listener(toSessionUser(session?.user)));
    return () => data.subscription.unsubscribe();
  },
  async signInWithPassword(email, password, options) {
    setRememberSession(options?.remember ?? true);
    await unwrap(sb().auth.signInWithPassword({ email, password, options: { captchaToken: options?.captchaToken } }));
  },
  async sendMagicLink(email, options) {
    // El enlace se abre en otra pestaña: la sesión tiene que poder persistir.
    setRememberSession(true);
    // shouldCreateUser: false → un enlace mágico nunca crea cuentas nuevas.
    await unwrap(sb().auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo("/"), captchaToken: options?.captchaToken } }));
  },
  async sendPasswordReset(email, options) {
    setRememberSession(true);
    // La plantilla del correo (flujo Deploy) apunta a /recuperar#token_hash=…;
    // redirectTo cubre la plantilla por defecto mientras no se haya aplicado.
    await unwrap(sb().auth.resetPasswordForEmail(email, { redirectTo: redirectTo(RECOVERY_PATH), captchaToken: options?.captchaToken }));
  },
  async verifyRecovery(tokenHash) {
    setRememberSession(true);
    await unwrap(sb().auth.verifyOtp({ token_hash: tokenHash, type: "recovery" }));
  },
  async updatePassword(password, options) {
    await unwrap(sb().auth.updateUser({ password }));
    if (options?.signOutOthers) await sb().auth.signOut({ scope: "others" });
  },
  async signOut(options) {
    // "global" revoca los tokens de refresco de todos los dispositivos.
    await sb().auth.signOut({ scope: options?.everywhere ? "global" : "local" });
    signedUrlCache.clear();
    await clearPrivateCaches();
  },

  async twoStepStatus() {
    const { data } = await sb().auth.getSession();
    if (!data.session) return { enabled: false, pending: false };
    // getUser trae los factores del servidor: si se activó en otro dispositivo,
    // esta sesión (aal1) también tiene que pedir el código.
    const { data: fresh } = await sb().auth.getUser();
    const enabled = (fresh.user?.factors ?? data.session.user.factors ?? [])
      .some((f) => f.factor_type === "totp" && f.status === "verified");
    const { data: level } = await sb().auth.mfa.getAuthenticatorAssuranceLevel();
    return { enabled, pending: enabled && level?.currentLevel !== "aal2" };
  },
  async startTwoStep() {
    // Un intento anterior sin terminar se descarta (el nombre debe ser único).
    const factors = await unwrap<{ all: Array<{ id: string; factor_type: string; status: string }> }>(sb().auth.mfa.listFactors());
    for (const f of factors.all.filter((x) => x.factor_type === "totp" && x.status !== "verified")) {
      await unwrap(sb().auth.mfa.unenroll({ factorId: f.id }));
    }
    const enrolled = await unwrap<{ id: string; totp: { secret: string; uri: string } }>(
      sb().auth.mfa.enroll({ factorType: "totp", friendlyName: TWO_STEP_NAME, issuer: TWO_STEP_ISSUER }));
    return { factorId: enrolled.id, secret: enrolled.totp.secret, uri: enrolled.totp.uri };
  },
  async confirmTwoStep(factorId, code) {
    await unwrap(sb().auth.mfa.challengeAndVerify({ factorId, code: normalizeCode(code) }));
  },
  async cancelTwoStep(factorId) {
    await unwrap(sb().auth.mfa.unenroll({ factorId }));
  },
  async verifyTwoStep(code) {
    await unwrap(sb().auth.mfa.challengeAndVerify({ factorId: await verifiedTotpId(), code: normalizeCode(code) }));
  },
  async disableTwoStep(code) {
    const factorId = await verifiedTotpId();
    // Confirmar con un código: quien encuentre el celular desbloqueado con la
    // sesión abierta no puede quitarla sin la app.
    await unwrap(sb().auth.mfa.challengeAndVerify({ factorId, code: normalizeCode(code) }));
    await unwrap(sb().auth.mfa.unenroll({ factorId }));
    // La sesión sigue en aal2 hasta refrescarse; se refresca ya para que todo quede al día.
    await sb().auth.refreshSession();
  },
};

const TWO_STEP_NAME = "App de autenticación";
const TWO_STEP_ISSUER = DEFAULT_TITLE;

async function verifiedTotpId(): Promise<string> {
  const factors = await unwrap<{ totp: Array<{ id: string; status: string }> }>(sb().auth.mfa.listFactors());
  const factor = factors.totp.find((f) => f.status === "verified");
  if (!factor) throw new AppError("La verificación en dos pasos no está activada.");
  return factor.id;
}

/** Inserta o actualiza una fila y devuelve la fila resultante mapeada. */
async function upsert<T>(table: string, row: Row, mapper: (r: Row) => T): Promise<T> {
  const query = row.id
    ? sb().from(table).update(row).eq("id", row.id as string).select().single()
    : sb().from(table).insert(row).select().single();
  return mapper(await unwrap<Row>(query));
}

async function remove(table: string, id: Uuid): Promise<void> {
  await unwrap(sb().from(table).delete().eq("id", id));
}

const content: ContentRepository = {
  async getSettings() {
    return map.toSettings(await unwrap<Row>(sb().from("site_settings").select("*").eq("id", 1).single()));
  },
  async updateSettings(patch) {
    const row = await unwrap<Row>(sb().from("site_settings").update(map.fromSettings(patch)).eq("id", 1).select().single());
    return map.toSettings(row);
  },
  async listSections() {
    const rows = await unwrap<Row[]>(sb().from("sections").select("*").order("position"));
    return rows.map(map.toSection);
  },
  saveSection: (section) => upsert("sections", map.fromSection(section), map.toSection),
  deleteSection: (id) => remove("sections", id),

  async listMilestones() {
    const rows = await unwrap<Row[]>(sb().from("milestones").select("*").order("happened_on").order("position"));
    return rows.map(map.toMilestone);
  },
  saveMilestone: (m) => upsert("milestones", map.fromMilestone(m), map.toMilestone),
  deleteMilestone: (id) => remove("milestones", id),

  async listDates() {
    const rows = await unwrap<Row[]>(sb().from("important_dates").select("*").order("event_date"));
    return rows.map(map.toDate);
  },
  saveDate: (d) => upsert("important_dates", map.fromDate(d), map.toDate),
  deleteDate: (id) => remove("important_dates", id),

  async listInterruptions(scope) {
    // Sin sesión no hay sorpresas: cada una es para una persona concreta.
    const { data } = await sb().auth.getSession();
    const me = data.session?.user.id;
    if (!me) return [];
    let query = sb().from("interruptions").select("*").order("starts_at", { ascending: false });
    if (scope === "all") {
      // Panel: sólo las que yo preparé (las que son para mí no se destapan).
      query = query.eq("created_by", me);
      return (await unwrap<Row[]>(query)).map(map.toInterruption);
    }
    const now = new Date().toISOString();
    if (scope === "received") {
      // Cajita: RLS ya deja sólo las que empezaron y siguen activas o ya vi.
      query = query.lte("starts_at", now);
      return (await unwrap<Row[]>(query)).map(map.toInterruption).filter((i) => isSurpriseFor(i, me));
    }
    query = query.eq("is_active", true).lte("starts_at", now).or(`ends_at.is.null,ends_at.gt.${now}`);
    return (await unwrap<Row[]>(query)).map(map.toInterruption).filter((i) => isSurpriseFor(i, me));
  },
  saveInterruption: (i) => upsert("interruptions", map.fromInterruption(i), map.toInterruption),
  deleteInterruption: (id) => remove("interruptions", id),
  async markInterruptionSeen(id) {
    const { data } = await sb().auth.getSession();
    if (!data.session) return; // los anónimos usan localStorage
    await unwrap(sb().from("interruption_views").upsert({ interruption_id: id }, { ignoreDuplicates: true }));
  },
  async listSeenInterruptions() {
    const { data } = await sb().auth.getSession();
    if (!data.session) return [];
    const rows = await unwrap<Row[]>(sb().from("interruption_views").select("interruption_id"));
    return rows.map((r) => String(r.interruption_id));
  },

  async reorder(table, orderedIds) {
    await unwrap(sb().rpc("reorder_items", { p_table: table, p_ids: orderedIds }));
  },

  async listBouquetNotes() {
    // RLS: un anónimo no lee ninguna (devuelve una lista vacía, sin error).
    const rows = await unwrap<Row[]>(sb().from("bouquet_notes").select("id, place, time_text, message"));
    return rows.map(map.toBouquetNote).filter((n): n is NonNullable<typeof n> => n !== null);
  },
  async saveBouquetNote(note) {
    const row = await unwrap<Row>(sb().from("bouquet_notes")
      .upsert({ id: note.dayId, place: note.place, time_text: note.time, message: note.message })
      .select("id, place, time_text, message").single());
    const saved = map.toBouquetNote(row);
    if (!saved) throw new Error("bouquet_notes: fila inesperada");
    return saved;
  },
};


const photos: PhotoRepository = {
  async list() {
    const rows = await unwrap<Row[]>(sb().from("photos").select("*").order("taken_on").order("position"));
    return rows.map(map.toPhoto);
  },
  save: (photo) => upsert("photos", map.fromPhoto(photo), map.toPhoto),
  async delete(photo) {
    await remove("photos", photo.id);
    const paths = [photo.storagePath, photo.thumbPath].filter((p): p is string => !!p);
    if (paths.length) await unwrap(sb().storage.from(PHOTO_BUCKET).remove(paths));
  },
  async upload(full, thumb, extension, thumbExtension = extension) {
    const id = crypto.randomUUID();
    const folder = new Date().toISOString().slice(0, 7); // YYYY-MM
    const storagePath = `${folder}/${id}.${extension}`;
    const thumbPath = `${folder}/${id}.thumb.${thumbExtension}`;
    const options = { cacheControl: "31536000", upsert: false, contentType: full.type };
    await unwrap(sb().storage.from(PHOTO_BUCKET).upload(storagePath, full, options));
    await unwrap(sb().storage.from(PHOTO_BUCKET).upload(thumbPath, thumb, { ...options, contentType: thumb.type }));
    return { storagePath, thumbPath };
  },
  async replace(photo, image) {
    const uploaded = await photos.upload(image.full, image.thumb, image.extension, image.thumbExtension);
    let saved: Photo;
    try {
      saved = await photos.save({
        ...photo, ...uploaded, externalUrl: null, width: image.width, height: image.height, bytes: image.full.size,
        sourceHash: image.sourceHash ?? null,
      });
    } catch (error) {
      await sb().storage.from(PHOTO_BUCKET).remove([uploaded.storagePath, uploaded.thumbPath]).catch(() => undefined);
      throw error;
    }
    // Los archivos viejos ya no los usa nadie (si falla, sólo queda basura).
    const old = [photo.storagePath, photo.thumbPath].filter((p): p is string => !!p);
    if (old.length) await sb().storage.from(PHOTO_BUCKET).remove(old).catch(() => undefined);
    return saved;
  },
  async resolveUrls(list) {
    const now = Date.now();
    const missing = new Set<string>();
    const waiting = new Set<Promise<void>>();
    for (const p of list) {
      for (const path of [p.storagePath, p.thumbPath]) {
        if (!path || (signedUrlCache.get(path)?.expires ?? 0) > now) continue;
        const inFlight = signingPhotos.get(path);
        if (inFlight) waiting.add(inFlight);
        else missing.add(path);
      }
    }
    if (missing.size) {
      const paths = [...missing];
      const request = (async () => {
        const signed = await unwrap<Array<{ path: string | null; signedUrl: string }>>(
          sb().storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_S),
        );
        rememberSigned(signed.filter((s) => s.path && s.signedUrl).map((s) => [s.path!, { url: s.signedUrl, expires: now + SIGNED_URL_CACHE_MS }]));
      })().finally(() => paths.forEach((path) => signingPhotos.delete(path)));
      paths.forEach((path) => signingPhotos.set(path, request));
      waiting.add(request);
    }
    await Promise.all(waiting);
    return photoUrlsFromCache(list, false);
  },
  cachedUrls: (list) => photoUrlsFromCache(list, mediaServedOffline()),
};

async function currentUserId(): Promise<Uuid> {
  const { data } = await sb().auth.getSession();
  if (!data.session) throw new Error("No hay sesión");
  return data.session.user.id;
}

/** URLs firmadas de un bucket privado, cacheadas por ruta. */
async function signedUrls(bucket: string, paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const key = (path: string) => `${bucket}:${path}`;
  const missing = [...new Set(paths)].filter((p) => !((signedUrlCache.get(key(p))?.expires ?? 0) > now));
  if (missing.length) {
    const signed = await unwrap<Array<{ path: string | null; signedUrl: string }>>(
      sb().storage.from(bucket).createSignedUrls(missing, SIGNED_URL_TTL_S),
    );
    rememberSigned(signed.filter((s) => s.path && s.signedUrl).map((s) => [key(s.path!), { url: s.signedUrl, expires: now + SIGNED_URL_CACHE_MS }]));
  }
  const result = new Map<string, string>();
  for (const p of paths) {
    const url = signedUrlCache.get(key(p))?.url;
    if (url) result.set(p, url);
  }
  return result;
}

/** Columnas del chat con el mensaje citado (FK reply_to) y las reacciones embebidos. */
const CHAT_COLUMNS = "*, reply:reply_to(id, sender_id, body, kind, sticker, deleted_at), reactions:chat_reactions(user_id, emoji)";

const messaging: MessagingRepository = {
  async listNotes() {
    const rows = await unwrap<Row[]>(sb().from("notes").select("*").order("created_at", { ascending: false }).limit(200));
    return rows.map(map.toNote);
  },
  async sendNote(note) {
    const row = await unwrap<Row>(
      sb().from("notes")
        .insert({ recipient_id: note.recipientId, kind: note.kind, title: note.title, body: note.body })
        .select().single(),
    );
    return map.toNote(row);
  },
  async markNoteRead(id) {
    await unwrap(sb().from("notes").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null));
  },
  deleteNote: (id) => remove("notes", id),

  async listChat(conversationId, { before, limit = 50 } = {}) {
    let query = sb().from("chat_messages").select(CHAT_COLUMNS).eq("conversation_id", conversationId)
      .order("created_at", { ascending: false }).limit(limit);
    if (before) query = query.lt("created_at", before);
    const rows = await unwrap<Row[]>(query);
    return rows.map(map.toChatMessage).reverse();
  },
  async sendChat(conversationId, body, { replyToId = null, image, sticker } = {}) {
    const row: Row = { conversation_id: conversationId, body, reply_to: replyToId, kind: "text" };
    const uploaded: string[] = [];
    if (image) {
      // Carpeta propia: la política del bucket sólo deja subir ahí.
      const folder = await currentUserId();
      const id = crypto.randomUUID();
      const path = `${folder}/${id}.${image.extension}`;
      const thumbPath = `${folder}/${id}.thumb.${image.thumbExtension ?? image.extension}`;
      const options = { cacheControl: "31536000", upsert: false };
      await unwrap(sb().storage.from(CHAT_BUCKET).upload(path, image.full, { ...options, contentType: image.full.type }));
      uploaded.push(path);
      await unwrap(sb().storage.from(CHAT_BUCKET).upload(thumbPath, image.thumb, { ...options, contentType: image.thumb.type }));
      uploaded.push(thumbPath);
      Object.assign(row, { kind: "image", image_path: path, thumb_path: thumbPath, image_width: image.width, image_height: image.height });
    } else if (sticker) {
      Object.assign(row, { kind: "sticker", sticker, body: "" });
    }
    try {
      return map.toChatMessage(await unwrap<Row>(sb().from("chat_messages").insert(row).select(CHAT_COLUMNS).single()));
    } catch (error) {
      // Sin mensaje no deben quedar fotos huérfanas en el almacenamiento.
      if (uploaded.length) await sb().storage.from(CHAT_BUCKET).remove(uploaded);
      throw error;
    }
  },
  resolveChatImages: (paths) => signedUrls(CHAT_BUCKET, paths),
  async editChat(id, body) {
    await unwrap(sb().rpc("chat_edit_message", { p_message: id, p_body: body }));
  },
  async deleteChat(id) {
    const paths = await unwrap<string[] | null>(sb().rpc("chat_delete_message", { p_message: id }));
    // La foto ya no la ve nadie: se quita también del almacenamiento.
    if (paths?.length) await sb().storage.from(CHAT_BUCKET).remove(paths);
  },
  async hideChat(id) {
    await unwrap(sb().from("chat_hidden_messages").insert({ message_id: id }));
  },
  async reactChat(id, emoji) {
    if (emoji === null) {
      const userId = await currentUserId();
      await unwrap(sb().from("chat_reactions").delete().eq("message_id", id).eq("user_id", userId));
      return;
    }
    await unwrap(sb().from("chat_reactions").upsert({ message_id: id, emoji }, { onConflict: "message_id,user_id" }));
  },
  async searchChat(conversationId, query) {
    const rows = await unwrap<Row[]>(sb().rpc("chat_search_messages", { p_conversation: conversationId, p_query: query }));
    return rows.map(map.toChatMessage);
  },
  async listChatPresence() {
    const rows = await unwrap<Row[]>(sb().from("chat_reads").select("user_id, last_seen_at, last_read_at"));
    return rows.map(map.toChatPresence);
  },
  async touchChatPresence({ read = false } = {}) {
    await unwrap(sb().rpc("chat_presence", { p_read: read }));
  },

  async listConversations() {
    const rows = await unwrap<Row[]>(sb().rpc("chat_inbox"));
    return rows.map(map.toChatConversation);
  },
  async listParticipants(conversationId) {
    const rows = await unwrap<Row[]>(sb().from("chat_participants")
      .select("conversation_id, user_id, last_read_at, typing_at").eq("conversation_id", conversationId));
    return rows.map(map.toChatParticipant);
  },
  async markConversationRead(conversationId) {
    await unwrap(sb().rpc("chat_mark_read", { p_conversation: conversationId }));
  },
  async sendTyping(conversationId) {
    await unwrap(sb().rpc("chat_typing", { p_conversation: conversationId }));
  },
  async updateConversation(conversationId, { pinned, archived, muted, clear }) {
    await unwrap(sb().rpc("chat_update_conversation", {
      p_conversation: conversationId, p_pinned: pinned ?? null, p_archived: archived ?? null,
      p_muted: muted ?? null, p_clear: clear ?? false,
    }));
  },
  async openDirectChat(userId) {
    return unwrap<Uuid>(sb().rpc("chat_open_direct", { p_user: userId }));
  },

  async searchPeople(query) {
    const rows = await unwrap<Row[]>(sb().rpc("chat_search_users", { p_query: query.slice(0, 80) }));
    return rows.map(map.toChatPerson);
  },
  async listContacts() {
    const rows = await unwrap<Row[]>(sb().from("chat_contacts").select("*").order("created_at", { ascending: false }));
    return rows.map(map.toChatContact);
  },
  async requestContact(userId, message = "") {
    const status = await unwrap<string>(sb().rpc("chat_request_contact", { p_user: userId, p_message: message.slice(0, 200) }));
    return status === "accepted" ? "accepted" : "pending";
  },
  async respondContact(contactId, accept) {
    return unwrap<Uuid | null>(sb().rpc("chat_respond_contact", { p_contact: contactId, p_accept: accept }));
  },
  async removeContact(userId) {
    await unwrap(sb().rpc("chat_remove_contact", { p_user: userId }));
  },
  async blockUser(userId) {
    await unwrap(sb().rpc("chat_block_user", { p_user: userId }));
  },
  async unblockUser(userId) {
    await unwrap(sb().rpc("chat_unblock_user", { p_user: userId }));
  },
  async listBlocked() {
    const rows = await unwrap<Row[]>(sb().from("chat_blocks").select("blocked_id"));
    return rows.map((r) => String(r.blocked_id));
  },

  async listNotifications(limit = 30) {
    const userId = await currentUserId();
    const rows = await unwrap<Row[]>(
      sb().from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit),
    );
    return rows.map(map.toNotification);
  },
  async markNotificationRead(id) {
    await unwrap(sb().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id));
  },
  async markAllNotificationsRead(kind) {
    await unwrap(sb().rpc("mark_notifications_read", { p_kind: kind ?? null }));
  },
  async sendTestNotification() {
    await unwrap(sb().rpc("send_test_notification"));
  },
};

const LIST_COLUMNS = "*, todo_list_members(user_id)";

/** Borra fotos del almacenamiento sin frenar lo demás si algo falla. */
async function removeListFiles(images: Row[]): Promise<void> {
  const paths = images.flatMap((i) => [i.path, i.thumb_path]).filter((p): p is string => typeof p === "string");
  for (let i = 0; i < paths.length; i += 100) {
    await sb().storage.from(LIST_BUCKET).remove(paths.slice(i, i + 100));
  }
}

const lists: ListsRepository = {
  async list() {
    const rows = await unwrap<Row[]>(
      sb().from("todo_lists").select(`${LIST_COLUMNS}, todo_items(parent_id, done_at, due_on)`).order("created_at", { ascending: false }),
    );
    return rows.map((r) => {
      const items = (Array.isArray(r.todo_items) ? r.todo_items as Row[] : []).map(map.toTodoItem);
      const list = map.toTodoList(r);
      const { total, done } = progressOf(items);
      return { ...list, total, done, nextDue: nextDueOf(items, list.dueOn) };
    });
  },
  async get(id) {
    const [list, items, materials, images] = await Promise.all([
      unwrap<Row | null>(sb().from("todo_lists").select(LIST_COLUMNS).eq("id", id).maybeSingle()),
      unwrap<Row[]>(sb().from("todo_items").select("*").eq("list_id", id).order("position")),
      unwrap<Row[]>(sb().from("todo_materials").select("*, todo_items!inner(list_id)").eq("todo_items.list_id", id).order("position")),
      unwrap<Row[]>(sb().from("todo_item_images").select("*").eq("list_id", id).order("created_at")),
    ]);
    if (!list) return null;
    return {
      list: map.toTodoList(list),
      items: items.map(map.toTodoItem),
      materials: materials.map(map.toTodoMaterial),
      images: images.map(map.toTodoImage),
    };
  },
  async create(input) {
    return unwrap<string>(sb().rpc("create_todo_list", {
      p_title: input.title.trim(),
      p_description: input.description.trim(),
      p_emoji: input.emoji,
      p_due_on: input.dueOn || null,
      p_member_ids: input.memberIds,
    }));
  },
  async update(id, patch) {
    const row: Row = {};
    if (patch.title !== undefined) row.title = patch.title.trim();
    if (patch.description !== undefined) row.description = patch.description;
    if (patch.emoji !== undefined) row.emoji = patch.emoji;
    if (patch.dueOn !== undefined) row.due_on = patch.dueOn || null;
    await unwrap(sb().from("todo_lists").update(row).eq("id", id));
  },
  async remove(id) {
    const images = await unwrap<Row[]>(sb().from("todo_item_images").select("path, thumb_path").eq("list_id", id));
    const deleted = await unwrap<Row[]>(sb().from("todo_lists").delete().eq("id", id).select("id"));
    if (!deleted.length) throw new AppError("Sólo quien creó la lista puede borrarla.");
    await removeListFiles(images);
  },
  async addMember(listId, userId) {
    await unwrap(sb().from("todo_list_members").insert({ list_id: listId, user_id: userId }));
  },
  async removeMember(listId, userId) {
    const deleted = await unwrap<Row[]>(
      sb().from("todo_list_members").delete().eq("list_id", listId).eq("user_id", userId).select("user_id"),
    );
    if (!deleted.length) throw new AppError("No puedes sacar a esta persona de la lista.");
  },

  async saveItem(item) {
    const row: Row = {};
    if (item.title !== undefined) row.title = item.title.trim();
    if (item.description !== undefined) row.description = item.description;
    if (item.dueOn !== undefined) row.due_on = item.dueOn || null;
    if (item.assigneeId !== undefined) row.assignee_id = item.assigneeId;
    if (item.parentId !== undefined) row.parent_id = item.parentId;
    const query = item.id
      ? sb().from("todo_items").update(row).eq("id", item.id).select().single()
      : sb().from("todo_items").insert({ ...row, list_id: item.listId }).select().single();
    return map.toTodoItem(await unwrap<Row>(query));
  },
  async setItemStatus(id, status) {
    // La hora, quién la empezó o terminó y la fecha límite de ese momento los
    // pone la base de datos; aquí sólo se dice qué fechas quedan vacías.
    const now = new Date().toISOString();
    const row: Row = status === "pending" ? { started_at: null, done_at: null }
      : status === "in_progress" ? { started_at: now, done_at: null }
      : { done_at: now };
    await unwrap(sb().from("todo_items").update(row).eq("id", id));
  },
  async deleteItem(id) {
    const subtasks = await unwrap<Row[]>(sb().from("todo_items").select("id").eq("parent_id", id));
    const ids = [id, ...subtasks.map((s) => String(s.id))];
    const images = await unwrap<Row[]>(sb().from("todo_item_images").select("path, thumb_path").in("item_id", ids));
    await remove("todo_items", id);
    await removeListFiles(images);
  },

  async saveMaterial(material) {
    const row: Row = {};
    if (material.name !== undefined) row.name = material.name.trim();
    if (material.quantity !== undefined) row.quantity = material.quantity.trim();
    if (material.isReady !== undefined) row.is_ready = material.isReady;
    const query = material.id
      ? sb().from("todo_materials").update(row).eq("id", material.id).select().single()
      : sb().from("todo_materials").insert({ ...row, item_id: material.itemId }).select().single();
    return map.toTodoMaterial(await unwrap<Row>(query));
  },
  deleteMaterial: (id) => remove("todo_materials", id),

  async addImage(listId, itemId, image) {
    // Carpeta de la lista: la política del bucket sólo deja subir ahí a sus miembros.
    const id = crypto.randomUUID();
    const path = `${listId}/${id}.${image.extension}`;
    const thumbPath = `${listId}/${id}.thumb.${image.thumbExtension ?? image.extension}`;
    const options = { cacheControl: "31536000", upsert: false };
    const uploaded: string[] = [];
    try {
      await unwrap(sb().storage.from(LIST_BUCKET).upload(path, image.full, { ...options, contentType: image.full.type }));
      uploaded.push(path);
      await unwrap(sb().storage.from(LIST_BUCKET).upload(thumbPath, image.thumb, { ...options, contentType: image.thumb.type }));
      uploaded.push(thumbPath);
      return map.toTodoImage(await unwrap<Row>(sb().from("todo_item_images").insert({
        item_id: itemId, list_id: listId, path, thumb_path: thumbPath, width: image.width, height: image.height,
      }).select().single()));
    } catch (error) {
      if (uploaded.length) await sb().storage.from(LIST_BUCKET).remove(uploaded);
      throw error;
    }
  },
  async deleteImage(image) {
    await remove("todo_item_images", image.id);
    await sb().storage.from(LIST_BUCKET).remove([image.path, image.thumbPath]);
  },
  resolveImages: (paths) => signedUrls(LIST_BUCKET, paths),
};

const DEDICATION_COLUMNS = "*, dedication_photos(*), dedication_songs(*), dedication_views(*)";

const toDedicationWithMedia = (r: Row) => ({
  dedication: map.toDedication(r),
  photos: (Array.isArray(r.dedication_photos) ? r.dedication_photos as Row[] : []).map(map.toDedicationPhoto)
    .sort((a, b) => a.position - b.position),
  songs: (Array.isArray(r.dedication_songs) ? r.dedication_songs as Row[] : []).map(map.toDedicationSong).sort(bySongPosition),
  views: (Array.isArray(r.dedication_views) ? r.dedication_views as Row[] : []).map(map.toDedicationView)
    .sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt)),
});

async function removeDedicationFiles(paths: Array<string | null | undefined>): Promise<void> {
  const clean = paths.filter((p): p is string => typeof p === "string" && p.length > 0);
  for (let i = 0; i < clean.length; i += 100) {
    await sb().storage.from(DEDICATION_BUCKET).remove(clean.slice(i, i + 100));
  }
}

function dedicationRow(input: Partial<DedicationInput>): Row {
  const row: Row = {};
  if (input.recipientId !== undefined) row.recipient_id = input.recipientId;
  if (input.title !== undefined) row.title = input.title.trim();
  if (input.message !== undefined) row.message = input.message;
  if (input.emoji !== undefined) row.emoji = input.emoji;
  if (input.dedicatedOn !== undefined) row.dedicated_on = input.dedicatedOn;
  return row;
}

/** El enlace ya canónico (YouTube/Spotify) y su tipo, o un error amable. */
function songSource(url: string): { source: "youtube" | "spotify" | "link"; url: string } {
  const link = parseSongLink(url);
  if (!link) throw new AppError("Ese enlace no es de una canción que se pueda agregar.");
  return { source: link.source, url: link.url };
}

const dedications: DedicationsRepository = {
  async list() {
    const rows = await unwrap<Row[]>(sb().from("dedications").select(DEDICATION_COLUMNS).order("dedicated_on", { ascending: false }));
    return rows.map(toDedicationWithMedia);
  },
  async get(id) {
    const row = await unwrap<Row | null>(sb().from("dedications").select(DEDICATION_COLUMNS).eq("id", id).maybeSingle());
    return row ? toDedicationWithMedia(row) : null;
  },
  async create(input) {
    // author_id lo pone la base (auth.uid()).
    return map.toDedication(await unwrap<Row>(sb().from("dedications").insert(dedicationRow(input)).select().single()));
  },
  async update(id, patch) {
    const rows = await unwrap<Row[]>(sb().from("dedications").update(dedicationRow(patch)).eq("id", id).select());
    if (!rows[0]) throw new AppError("Sólo quien escribió la dedicatoria puede cambiarla.");
    return map.toDedication(rows[0]);
  },
  async remove(id) {
    const [photos, songs] = await Promise.all([
      unwrap<Row[]>(sb().from("dedication_photos").select("path, thumb_path").eq("dedication_id", id)),
      unwrap<Row[]>(sb().from("dedication_songs").select("audio_path").eq("dedication_id", id)),
    ]);
    const deleted = await unwrap<Row[]>(sb().from("dedications").delete().eq("id", id).select("id"));
    if (!deleted.length) throw new AppError("Sólo quien escribió la dedicatoria puede cambiarla.");
    await removeDedicationFiles([...photos.flatMap((p) => [p.path, p.thumb_path]), ...songs.map((s) => s.audio_path)] as string[]);
  },

  async addPhoto(dedicationId, image) {
    // Carpeta de la dedicatoria: la política del bucket sólo deja subir ahí a quien la escribió.
    const id = crypto.randomUUID();
    const path = `${dedicationId}/${id}.${image.extension}`;
    const thumbPath = `${dedicationId}/${id}.thumb.${image.thumbExtension ?? image.extension}`;
    const options = { cacheControl: "31536000", upsert: false };
    const uploaded: string[] = [];
    try {
      await unwrap(sb().storage.from(DEDICATION_BUCKET).upload(path, image.full, { ...options, contentType: image.full.type }));
      uploaded.push(path);
      await unwrap(sb().storage.from(DEDICATION_BUCKET).upload(thumbPath, image.thumb, { ...options, contentType: image.thumb.type }));
      uploaded.push(thumbPath);
      return map.toDedicationPhoto(await unwrap<Row>(sb().from("dedication_photos").insert({
        dedication_id: dedicationId, path, thumb_path: thumbPath, width: image.width, height: image.height,
      }).select().single()));
    } catch (error) {
      if (uploaded.length) await removeDedicationFiles(uploaded);
      throw error;
    }
  },
  async deletePhoto(photo) {
    await remove("dedication_photos", photo.id);
    await removeDedicationFiles([photo.path, photo.thumbPath]);
  },
  async replacePhoto(photo, image) {
    const id = crypto.randomUUID();
    const path = `${photo.dedicationId}/${id}.${image.extension}`;
    const thumbPath = `${photo.dedicationId}/${id}.thumb.${image.thumbExtension ?? image.extension}`;
    const options = { cacheControl: "31536000", upsert: false };
    const uploaded: string[] = [];
    let saved: DedicationPhoto;
    try {
      await unwrap(sb().storage.from(DEDICATION_BUCKET).upload(path, image.full, { ...options, contentType: image.full.type }));
      uploaded.push(path);
      await unwrap(sb().storage.from(DEDICATION_BUCKET).upload(thumbPath, image.thumb, { ...options, contentType: image.thumb.type }));
      uploaded.push(thumbPath);
      saved = map.toDedicationPhoto(await unwrap<Row>(sb().from("dedication_photos")
        .update({ path, thumb_path: thumbPath, width: image.width, height: image.height })
        .eq("id", photo.id).select().single()));
    } catch (error) {
      if (uploaded.length) await removeDedicationFiles(uploaded);
      throw error;
    }
    await removeDedicationFiles([photo.path, photo.thumbPath]).catch(() => undefined);
    return saved;
  },

  async addSong(input) {
    const { source, url } = songSource(input.url);
    return map.toDedicationSong(await unwrap<Row>(sb().from("dedication_songs").insert({
      dedication_id: input.dedicationId, title: input.title.trim(), artist: input.artist.trim(), note: input.note.trim(), source, url,
    }).select().single()));
  },
  async addAudioSong(input) {
    const type = AUDIO_TYPES[input.extension as AudioExtension];
    if (!type) throw new AppError("Ese archivo no es de audio (usa MP3, M4A, OGG, WAV, WEBM o FLAC).");
    const path = `${input.dedicationId}/${crypto.randomUUID()}.${input.extension}`;
    await unwrap(sb().storage.from(DEDICATION_BUCKET).upload(path, input.file, { cacheControl: "31536000", upsert: false, contentType: type }));
    try {
      return map.toDedicationSong(await unwrap<Row>(sb().from("dedication_songs").insert({
        dedication_id: input.dedicationId, title: input.title.trim(), artist: input.artist.trim(), note: input.note.trim(),
        source: "audio", audio_path: path,
      }).select().single()));
    } catch (error) {
      await removeDedicationFiles([path]);
      throw error;
    }
  },
  async updateSong(id, patch) {
    const row: Row = {};
    if (patch.title !== undefined) row.title = patch.title.trim();
    if (patch.artist !== undefined) row.artist = patch.artist.trim();
    if (patch.note !== undefined) row.note = patch.note.trim();
    if (patch.url !== undefined && patch.url !== null) row.url = songSource(patch.url).url;
    const rows = await unwrap<Row[]>(sb().from("dedication_songs").update(row).eq("id", id).select());
    if (!rows[0]) throw new AppError("Sólo quien escribió la dedicatoria puede cambiarla.");
    return map.toDedicationSong(rows[0]);
  },
  async deleteSong(song) {
    await remove("dedication_songs", song.id);
    if (song.audioPath) await removeDedicationFiles([song.audioPath]);
  },
  async reorderSongs(dedicationId, orderedIds) {
    await unwrap(sb().rpc("reorder_dedication_songs", { p_dedication: dedicationId, p_ids: orderedIds }));
  },
  async markSeen(dedicationId) {
    await unwrap(sb().rpc("mark_dedication_seen", { p_dedication: dedicationId }));
  },
  resolveMedia: (paths) => signedUrls(DEDICATION_BUCKET, paths),
};

const music: MusicRepository = {
  async search(query) {
    const q = normalizeQuery(query);
    const result = await invokeFunction<{ provider?: string; fallback?: string; tracks?: unknown[] }>("music-search", { query: q });
    const youtube = result.provider === "youtube";
    const fallback = result.fallback === "quota" || result.fallback === "error" ? result.fallback : "no_key";
    return {
      provider: youtube ? "youtube" : "itunes",
      tracks: (result.tracks ?? []).flatMap((t) => sanitizeTrack(t) ?? []),
      ...(youtube ? {} : { fallback }),
    };
  },
  async listPlaylists() {
    const rows = await unwrap<Row[]>(sb().from("music_playlists")
      .select("*, music_playlist_songs(*)").order("updated_at", { ascending: false }));
    return sortPlaylists(rows.map((r) => ({
      playlist: map.toMusicPlaylist(r),
      songs: ((r.music_playlist_songs as Row[] | null) ?? []).map(map.toMusicPlaylistSong),
    })));
  },
  async createPlaylist(input) {
    return map.toMusicPlaylist(await unwrap<Row>(sb().from("music_playlists")
      .insert({ name: input.name.trim(), emoji: input.emoji }).select().single()));
  },
  async updatePlaylist(id, patch) {
    const row: Row = {};
    if (patch.name !== undefined) row.name = patch.name.trim();
    if (patch.emoji !== undefined) row.emoji = patch.emoji;
    const rows = await unwrap<Row[]>(sb().from("music_playlists").update(row).eq("id", id).select());
    if (!rows[0]) throw new AppError("Esa playlist no existe.");
    return map.toMusicPlaylist(rows[0]);
  },
  async deletePlaylist(id) {
    await unwrap(sb().from("music_playlists").delete().eq("id", id));
  },
  async addSong(playlistId, track) {
    const clean = sanitizeTrack(track);
    if (!clean) throw new AppError("Esa canción no se puede guardar.");
    return map.toMusicPlaylistSong(await unwrap<Row>(sb().from("music_playlist_songs").insert({
      playlist_id: playlistId, title: clean.title, artist: clean.artist, source: clean.source, url: clean.url,
      artwork_url: clean.artworkUrl, duration_sec: clean.durationSec,
    }).select().single()));
  },
  async removeSong(id) {
    await unwrap(sb().from("music_playlist_songs").delete().eq("id", id));
  },
  async reorderSongs(playlistId, orderedIds) {
    await unwrap(sb().rpc("reorder_music_playlist", { p_playlist: playlistId, p_ids: orderedIds }));
  },
};

/**
 * Llama a una Edge Function. Sus mensajes de error ya están en español y
 * pensados para el usuario, así que se muestran tal cual.
 */
async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().functions.invoke<T & { error?: string }>(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = (await (error.context as Response).json().catch(() => null)) as { error?: string } | null;
      if (payload?.error) throw new AppError(fromServer(payload.error), { cause: error });
    }
    throw new Error(error.message, { cause: error });
  }
  if (data?.error) throw new AppError(fromServer(data.error));
  return data as T;
}

/** Edge Function admin-users (usa la service role en el servidor). */
async function adminUsers(body: Record<string, unknown>): Promise<void> {
  await invokeFunction("admin-users", body);
}

const users: UserRepository = {
  async getProfile(id) {
    const row = await unwrap<Row | null>(sb().from("profiles").select("*").eq("id", id).maybeSingle());
    return row ? map.toProfile(row) : null;
  },
  async listProfiles() {
    return (await unwrap<Row[]>(sb().from("profiles").select("*").order("created_at"))).map(map.toProfile);
  },
  async updateProfile(id, patch) {
    const row: Row = {};
    if (patch.displayName !== undefined) row.display_name = patch.displayName;
    if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl;
    if (patch.role !== undefined) row.role = patch.role;
    if (patch.isActive !== undefined) row.is_active = patch.isActive;
    const updated = await unwrap<Row>(sb().from("profiles").update(row).eq("id", id).select().single());
    if (patch.isActive !== undefined) await adminUsers({ action: "set_active", userId: id, active: patch.isActive });
    return map.toProfile(updated);
  },
  async updateMyColors(colors) {
    const updated = await unwrap<Row>(
      sb().from("profiles").update({ theme_colors: sanitizeColors(colors) }).eq("id", await currentUserId()).select().single(),
    );
    return map.toProfile(updated);
  },
  async updateMyProfile(patch) {
    const row: Row = {};
    if (patch.displayName !== undefined) row.display_name = patch.displayName.trim().slice(0, 80);
    if (patch.avatarEmoji !== undefined) row.avatar_emoji = patch.avatarEmoji || null;
    if (patch.bio !== undefined) row.bio = patch.bio.trim().slice(0, 160);
    if (patch.birthday !== undefined) row.birthday = patch.birthday || null;
    const updated = await unwrap<Row>(sb().from("profiles").update(row).eq("id", await currentUserId()).select().single());
    return map.toProfile(updated);
  },
  async setMyAvatar(image) {
    const id = await currentUserId();
    const current = await unwrap<Row>(sb().from("profiles").select("avatar_path").eq("id", id).single());
    let path: string | null = null;
    if (image) {
      // Carpeta propia: la política del bucket sólo deja subir ahí.
      path = `${id}/${crypto.randomUUID()}.${image.extension}`;
      await unwrap(sb().storage.from(AVATAR_BUCKET).upload(path, image.full, { cacheControl: "31536000", upsert: false, contentType: image.full.type }));
    }
    try {
      const updated = await unwrap<Row>(sb().from("profiles").update({ avatar_path: path }).eq("id", id).select().single());
      if (typeof current.avatar_path === "string") await sb().storage.from(AVATAR_BUCKET).remove([current.avatar_path]);
      return map.toProfile(updated);
    } catch (error) {
      if (path) await sb().storage.from(AVATAR_BUCKET).remove([path]);
      throw error;
    }
  },
  resolveAvatars: (paths) => signedUrls(AVATAR_BUCKET, paths),
  async myPermissions() {
    const rows = await unwrap<string[] | Array<{ my_permissions: string }>>(sb().rpc("my_permissions"));
    return rows.map((r) => (typeof r === "string" ? r : r.my_permissions));
  },
  async listPermissions() {
    const rows = await unwrap<Row[]>(sb().from("permissions").select("*").order("key"));
    return rows.map((r) => ({ key: String(r.key), description: String(r.description) }));
  },
  async listRolePermissions() {
    const rows = await unwrap<Row[]>(sb().from("role_permissions").select("*"));
    return rows.map((r) => ({ role: r.role as never, permission: String(r.permission) }));
  },
  async setRolePermission(role, permission, granted) {
    await unwrap(
      granted
        ? sb().from("role_permissions").upsert({ role, permission }, { ignoreDuplicates: true })
        : sb().from("role_permissions").delete().eq("role", role).eq("permission", permission),
    );
  },
  createUser: (input) => adminUsers({ action: input.password ? "create" : "invite", ...input, redirectTo: redirectTo("/entrar") }),
  deleteUser: (id) => adminUsers({ action: "delete", userId: id }),
  async createRecoveryLink(id) {
    const { tokenHash } = await invokeFunction<{ tokenHash: string }>("admin-users", { action: "recovery_link", userId: id });
    return tokenHash;
  },
  async listTwoStepUsers() {
    const rows = await unwrap<Array<string | { two_step_users: string }>>(sb().rpc("two_step_users"));
    return rows.map((r) => (typeof r === "string" ? r : r.two_step_users));
  },
  resetTwoStep: (id) => adminUsers({ action: "reset_two_step", userId: id }),
  async listAudit({ page, pageSize, table, actorId, action, from, to, order = "desc" }) {
    let query = sb().from("audit_log").select("*", { count: "exact" })
      .order("created_at", { ascending: order === "asc" })
      .order("id", { ascending: order === "asc" })
      .range(page * pageSize, page * pageSize + pageSize - 1);
    if (table) query = query.eq("table_name", table);
    if (action) query = query.eq("action", action);
    if (actorId) query = actorId === "system" ? query.is("actor_id", null) : query.eq("actor_id", actorId);
    if (from) query = query.gte("created_at", from);
    if (to) query = query.lt("created_at", to);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message, { cause: error });
    return { entries: (data as Row[]).map(map.toAudit), total: count ?? 0 };
  },
};

const activity: ActivityRepository = {
  async track({ sessionId, viewId, device, path, section, deltaSeconds }) {
    await unwrap(sb().rpc("activity_track", {
      p_session: sessionId, p_view: viewId, p_device: device,
      p_path: path, p_section: section, p_delta: Math.round(deltaSeconds),
    }));
  },
  async summary(filters) {
    let sessionsQuery = sb().from("activity_sessions").select("*");
    let viewsQuery = sb().from("activity_page_views").select("section, seconds");
    if (filters.userId) { sessionsQuery = sessionsQuery.eq("user_id", filters.userId); viewsQuery = viewsQuery.eq("user_id", filters.userId); }
    if (filters.from) { sessionsQuery = sessionsQuery.gte("started_at", filters.from); viewsQuery = viewsQuery.gte("started_at", filters.from); }
    if (filters.to) { sessionsQuery = sessionsQuery.lt("started_at", filters.to); viewsQuery = viewsQuery.lt("started_at", filters.to); }
    const sessions = (await unwrap<Row[]>(sessionsQuery)).map(map.toActivitySession);
    const views = (await unwrap<Row[]>(viewsQuery)).map((r) => {
      const v = map.toPageView(r);
      return { section: v.section, seconds: v.seconds };
    });
    return summarizeActivity(sessions, views);
  },
  async listSessions({ page, pageSize, order = "desc", userId, from, to }) {
    let query = sb().from("activity_sessions").select("*", { count: "exact" })
      .order("started_at", { ascending: order === "asc" })
      .range(page * pageSize, page * pageSize + pageSize - 1);
    if (userId) query = query.eq("user_id", userId);
    if (from) query = query.gte("started_at", from);
    if (to) query = query.lt("started_at", to);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message, { cause: error });
    return { sessions: (data as Row[]).map(map.toActivitySession), total: count ?? 0 };
  },
  async sessionPages(sessionId) {
    const rows = await unwrap<Row[]>(sb().from("activity_page_views").select("*")
      .eq("session_id", sessionId).order("started_at", { ascending: true }));
    return rows.map(map.toPageView);
  },
  async bouquetViews({ limit = 50, dayId, userId, from, to }) {
    let query = sb().from("activity_page_views").select("*")
      .eq("section", "ramo")
      .order("started_at", { ascending: false })
      .limit(limit);
    if (dayId) query = query.like("path", `/ramo/${dayId}/%`);
    if (userId) query = query.eq("user_id", userId);
    if (from) query = query.gte("started_at", from);
    if (to) query = query.lt("started_at", to);
    return (await unwrap<Row[]>(query)).map(map.toPageView);
  },
};

const invitations: InvitationRepository = {
  async list() {
    const rows = await unwrap<Row[]>(sb().from("invitations").select("id, role, note, created_at, expires_at, used_at")
      .order("created_at", { ascending: false }).limit(50));
    return rows.map(map.toInvitation);
  },
  async create({ role, note, expiresInHours }) {
    const token = generateInviteToken();
    const row = await unwrap<Row>(sb().from("invitations").insert({
      token_hash: await hashInviteToken(token),
      role,
      note: note.trim().slice(0, 80),
      expires_at: expiryFromNow(expiresInHours),
    }).select("id, role, note, created_at, expires_at, used_at").single());
    return { invitation: map.toInvitation(row), token };
  },
  async revoke(id) {
    await unwrap(sb().from("invitations").delete().eq("id", id));
  },
  async check(token) {
    return invokeFunction<{ valid: boolean; role?: InvitableRole }>("redeem-invite", { action: "check", token });
  },
  async redeem(input) {
    await invokeFunction("redeem-invite", { action: "redeem", ...input });
  },
};

let channelSeq = 0;

const realtime: RealtimeGateway = {
  subscribe(tables: RealtimeTable[], listener: (change: RealtimeChange) => void) {
    const channel = sb().channel(`app-${++channelSeq}`);
    for (const table of tables) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, (payload) => {
        listener({
          table,
          type: payload.eventType,
          record: Object.keys(payload.new ?? {}).length ? (payload.new as Row) : null,
          old: Object.keys(payload.old ?? {}).length ? (payload.old as Row) : null,
        });
      });
    }
    channel.subscribe();
    return () => void sb().removeChannel(channel);
  },
};

const push: PushRepository = {
  async register(s) {
    // Vía RPC: si el celular era de otra cuenta, pasa a la que inició sesión.
    await unwrap(sb().rpc("register_push_subscription", {
      p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_user_agent: s.userAgent,
    }));
  },
  async unregister(endpoint) {
    await unwrap(sb().from("push_subscriptions").delete().eq("endpoint", endpoint));
  },
};

const legal: LegalRepository = {
  async myConsents() {
    const { data: session } = await sb().auth.getSession();
    const userId = session.session?.user.id;
    if (!userId) return [];
    const rows = await unwrap(sb().from("legal_consents").select("version, accepted_at").eq("user_id", userId).order("accepted_at", { ascending: false }));
    return (rows as Array<{ version: string; accepted_at: string }>).map((r) => ({ version: r.version, acceptedAt: r.accepted_at }));
  },
  async accept(version) {
    // user_id lo pone la base (auth.uid()) y RLS no deja registrarlo por otra persona.
    // Aceptar dos veces la misma versión (otra pestaña) no es un error.
    await unwrap(sb().from("legal_consents").upsert(
      { version, user_agent: navigator.userAgent.slice(0, 300) },
      { onConflict: "user_id,version", ignoreDuplicates: true },
    ));
  },
};

export const supabaseBackend: Backend = {
  mode: "supabase",
  auth,
  content,
  photos,
  messaging,
  lists,
  dedications,
  music,
  users,
  activity,
  invitations,
  realtime,
  push,
  legal,
};
