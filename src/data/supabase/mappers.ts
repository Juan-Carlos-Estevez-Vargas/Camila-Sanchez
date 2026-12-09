/**
 * Traductores fila (snake_case) <-> dominio (camelCase). Cada campo pasa por
 * los normalizadores para que datos corruptos nunca rompan la UI.
 */
import {
  normalizeAnimation, normalizeEffects, normalizeSectionContent, normalizeTheme, safeMusicUrl,
} from "@/domain/defaults";
import { normalizeTranslations } from "@/domain/contentTranslations";
import { normalizeBouquetNote, type BouquetNote } from "@/domain/bouquets";
import { sanitizeColors } from "@/domain/palettes";
import { MUSIC_SOURCES, type MusicPlaylist, type MusicPlaylistSong, type MusicSource } from "@/domain/music";
import type {
  ActivityDevice, ActivitySession, PageView,
  AppNotification, AuditEntry, ChatContact, ChatConversation, ChatKind, ChatLastMessage, ChatMessage, ChatParticipant,
  ChatPerson, ChatPresence, ChatReaction, ChatRelation, ImportantDate, Interruption, Invitation, InvitableRole,
  Milestone, Note, Photo, Profile, Section, SectionKind, SiteSettings, TodoImage, TodoItem, TodoList, TodoMaterial,
  Dedication, DedicationPhoto, DedicationSong, DedicationView, SongSource,
} from "@/domain/types";
import { SONG_SOURCES } from "@/domain/types";
import type { Row } from "./client";

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown, fallback = 0): number => (typeof v === "number" ? v : fallback);
const numOrNull = (v: unknown): number | null => (typeof v === "number" ? v : null);

export const toSettings = (r: Row): SiteSettings => ({
  siteTitle: str(r.site_title),
  siteSubtitle: str(r.site_subtitle),
  relationshipStart: strOrNull(r.relationship_start),
  relationshipEnd: strOrNull(r.relationship_end),
  isPublic: r.is_public === true,
  musicUrl: safeMusicUrl(r.music_url),
  theme: normalizeTheme(r.theme),
  effects: normalizeEffects(r.effects),
  updatedAt: str(r.updated_at),
  translations: normalizeTranslations(r.translations),
});

export const fromSettings = (s: Partial<SiteSettings>): Row => {
  const row: Row = {};
  if (s.siteTitle !== undefined) row.site_title = s.siteTitle;
  if (s.siteSubtitle !== undefined) row.site_subtitle = s.siteSubtitle;
  if (s.relationshipStart !== undefined) row.relationship_start = s.relationshipStart;
  if (s.relationshipEnd !== undefined) row.relationship_end = s.relationshipEnd;
  if (s.isPublic !== undefined) row.is_public = s.isPublic;
  if (s.musicUrl !== undefined) row.music_url = s.musicUrl;
  if (s.theme !== undefined) row.theme = s.theme;
  if (s.effects !== undefined) row.effects = s.effects;
  if (s.translations !== undefined) row.translations = s.translations;
  return row;
};

export const toSection = (r: Row): Section => {
  const kind = str(r.kind) as SectionKind;
  return {
    id: str(r.id),
    kind,
    title: str(r.title),
    subtitle: str(r.subtitle),
    animation: normalizeAnimation(r.animation),
    position: num(r.position),
    isVisible: r.is_visible !== false,
    content: normalizeSectionContent(kind, r.content),
    translations: normalizeTranslations(r.translations),
  } as Section;
};

export const fromSection = (
  s: Partial<Omit<Section, "kind" | "content">> & { kind?: SectionKind; content?: unknown },
): Row => ({
  ...(s.id ? { id: s.id } : {}),
  kind: s.kind,
  title: s.title,
  subtitle: s.subtitle,
  animation: s.animation,
  position: s.position,
  is_visible: s.isVisible,
  content: s.content,
  translations: s.translations,
});

export const toPhoto = (r: Row): Photo => ({
  id: str(r.id),
  storagePath: strOrNull(r.storage_path),
  thumbPath: strOrNull(r.thumb_path),
  externalUrl: strOrNull(r.external_url),
  caption: str(r.caption),
  takenOn: str(r.taken_on),
  position: num(r.position),
  width: numOrNull(r.width),
  height: numOrNull(r.height),
  bytes: numOrNull(r.bytes),
  sourceHash: strOrNull(r.source_hash),
  createdAt: str(r.created_at),
});

export const fromPhoto = (p: Partial<Photo>): Row => ({
  ...(p.id ? { id: p.id } : {}),
  storage_path: p.storagePath,
  thumb_path: p.thumbPath,
  external_url: p.externalUrl,
  caption: p.caption,
  taken_on: p.takenOn,
  position: p.position,
  width: p.width,
  height: p.height,
  bytes: p.bytes,
  source_hash: p.sourceHash,
});

export const toMilestone = (r: Row): Milestone => ({
  id: str(r.id),
  title: str(r.title),
  description: str(r.description),
  happenedOn: str(r.happened_on),
  icon: str(r.icon, "💖"),
  photoId: strOrNull(r.photo_id),
  position: num(r.position),
  translations: normalizeTranslations(r.translations),
});

export const fromMilestone = (m: Partial<Milestone>): Row => ({
  ...(m.id ? { id: m.id } : {}),
  title: m.title,
  description: m.description,
  happened_on: m.happenedOn,
  icon: m.icon,
  photo_id: m.photoId,
  position: m.position,
  translations: m.translations,
});

export const toDate = (r: Row): ImportantDate => ({
  id: str(r.id),
  title: str(r.title),
  eventDate: str(r.event_date),
  recursYearly: r.recurs_yearly !== false,
  icon: str(r.icon, "🎉"),
  message: str(r.message),
  isVisible: r.is_visible !== false,
  onlyTogether: r.only_together === true,
  translations: normalizeTranslations(r.translations),
});

export const fromDate = (d: Partial<ImportantDate>): Row => ({
  ...(d.id ? { id: d.id } : {}),
  title: d.title,
  event_date: d.eventDate,
  recurs_yearly: d.recursYearly,
  icon: d.icon,
  message: d.message,
  is_visible: d.isVisible,
  only_together: d.onlyTogether,
  translations: d.translations,
});

export const toInterruption = (r: Row): Interruption => ({
  id: str(r.id),
  title: str(r.title),
  body: str(r.body),
  style: (["modal", "banner", "confetti", "hearts"].includes(str(r.style)) ? r.style : "modal") as Interruption["style"],
  startsAt: str(r.starts_at),
  endsAt: strOrNull(r.ends_at),
  isActive: r.is_active !== false,
  showOnce: r.show_once !== false,
  recipientId: strOrNull(r.recipient_id),
  createdBy: strOrNull(r.created_by),
});

export const fromInterruption = (i: Partial<Interruption>): Row => ({
  ...(i.id ? { id: i.id } : {}),
  title: i.title,
  body: i.body,
  style: i.style,
  starts_at: i.startsAt,
  ends_at: i.endsAt,
  is_active: i.isActive,
  show_once: i.showOnce,
  recipient_id: i.recipientId,
});

export const toProfile = (r: Row): Profile => ({
  id: str(r.id),
  displayName: str(r.display_name),
  avatarUrl: strOrNull(r.avatar_url),
  role: (["super_admin", "editor", "viewer"].includes(str(r.role)) ? r.role : "viewer") as Profile["role"],
  isActive: r.is_active !== false,
  createdAt: str(r.created_at),
  avatarPath: strOrNull(r.avatar_path),
  avatarEmoji: strOrNull(r.avatar_emoji),
  bio: str(r.bio),
  birthday: strOrNull(r.birthday),
  themeColors: sanitizeColors(r.theme_colors),
});

export const toInvitation = (r: Row): Invitation => ({
  id: str(r.id),
  role: (r.role === "viewer" ? "viewer" : "editor") as InvitableRole,
  note: str(r.note),
  createdAt: str(r.created_at),
  expiresAt: str(r.expires_at),
  usedAt: strOrNull(r.used_at),
});

export const toNote = (r: Row): Note => ({
  id: str(r.id),
  senderId: str(r.sender_id),
  recipientId: str(r.recipient_id),
  kind: str(r.kind, "note") as Note["kind"],
  title: str(r.title),
  body: str(r.body),
  readAt: strOrNull(r.read_at),
  createdAt: str(r.created_at),
});

export const toChatMessage = (r: Row): ChatMessage => {
  // `reply` es el mensaje citado, embebido con reply:reply_to(...).
  const embedded = Array.isArray(r.reply) ? r.reply[0] : r.reply;
  const reply = embedded && typeof embedded === "object" ? (embedded as Row) : null;
  const imagePath = strOrNull(r.image_path);
  return {
    id: str(r.id),
    conversationId: str(r.conversation_id),
    senderId: str(r.sender_id),
    kind: toChatKind(r.kind),
    body: str(r.body),
    image: imagePath
      ? { path: imagePath, thumbPath: str(r.thumb_path, imagePath), width: numOrNull(r.image_width), height: numOrNull(r.image_height) }
      : null,
    sticker: strOrNull(r.sticker),
    createdAt: str(r.created_at),
    replyTo: reply
      ? {
        id: str(reply.id), senderId: str(reply.sender_id), body: str(reply.body), kind: toChatKind(reply.kind),
        sticker: strOrNull(reply.sticker), deleted: Boolean(reply.deleted_at),
      }
      : null,
    editedAt: strOrNull(r.edited_at),
    deletedAt: strOrNull(r.deleted_at),
    reactions: Array.isArray(r.reactions) ? (r.reactions as Row[]).map(toChatReaction) : [],
  };
};

export const toChatReaction = (r: Row): ChatReaction => ({ userId: str(r.user_id), emoji: str(r.emoji) });

const toLastMessage = (v: unknown): ChatLastMessage | null => {
  if (!v || typeof v !== "object") return null;
  const r = v as Row;
  return {
    id: str(r.id), senderId: str(r.sender_id), kind: toChatKind(r.kind), body: str(r.body),
    sticker: strOrNull(r.sticker), image: r.image_path ? { path: str(r.image_path) } : null,
    createdAt: str(r.created_at), deleted: Boolean(r.deleted_at),
  };
};

export const toChatConversation = (r: Row): ChatConversation => ({
  id: str(r.conversation_id ?? r.id),
  kind: r.kind === "group" ? "group" : "direct",
  title: str(r.title),
  createdAt: str(r.created_at),
  lastMessageAt: strOrNull(r.last_message_at),
  participantIds: Array.isArray(r.participant_ids) ? r.participant_ids.filter((x): x is string => typeof x === "string") : [],
  pinnedAt: strOrNull(r.pinned_at),
  archivedAt: strOrNull(r.archived_at),
  muted: r.muted === true,
  lastReadAt: strOrNull(r.last_read_at),
  unread: num(r.unread),
  lastMessage: toLastMessage(r.last_message),
});

export const toChatParticipant = (r: Row): ChatParticipant => ({
  conversationId: str(r.conversation_id),
  userId: str(r.user_id),
  lastReadAt: strOrNull(r.last_read_at),
  typingAt: strOrNull(r.typing_at),
});

export const toChatContact = (r: Row): ChatContact => ({
  id: str(r.id),
  requesterId: str(r.requester_id),
  addresseeId: str(r.addressee_id),
  status: r.status === "accepted" ? "accepted" : "pending",
  message: str(r.message),
  createdAt: str(r.created_at),
  respondedAt: strOrNull(r.responded_at),
});

const RELATIONS: readonly ChatRelation[] = ["none", "outgoing", "incoming", "contact", "blocked"];

export const toChatPerson = (r: Row): ChatPerson => ({
  id: str(r.id),
  displayName: str(r.display_name),
  avatarPath: strOrNull(r.avatar_path),
  avatarEmoji: strOrNull(r.avatar_emoji),
  bio: str(r.bio),
  relation: RELATIONS.includes(r.relation as ChatRelation) ? (r.relation as ChatRelation) : "none",
  contactId: strOrNull(r.contact_id),
});

const CHAT_KINDS: readonly ChatKind[] = ["text", "image", "sticker"];
const toChatKind = (v: unknown): ChatKind => (CHAT_KINDS.includes(v as ChatKind) ? (v as ChatKind) : "text");


export const toChatPresence = (r: Row): ChatPresence => ({
  userId: str(r.user_id),
  lastSeenAt: str(r.last_seen_at),
  lastReadAt: strOrNull(r.last_read_at),
});

export const toNotification = (r: Row): AppNotification => ({
  id: str(r.id),
  userId: str(r.user_id),
  kind: str(r.kind, "system") as AppNotification["kind"],
  title: str(r.title),
  body: str(r.body),
  link: strOrNull(r.link),
  readAt: strOrNull(r.read_at),
  createdAt: str(r.created_at),
});

export const toAudit = (r: Row): AuditEntry => ({
  id: num(r.id),
  actorId: strOrNull(r.actor_id),
  action: str(r.action) as AuditEntry["action"],
  tableName: str(r.table_name),
  recordId: strOrNull(r.record_id),
  oldData: (r.old_data as Record<string, unknown> | null) ?? null,
  newData: (r.new_data as Record<string, unknown> | null) ?? null,
  createdAt: str(r.created_at),
});

/** Fila de bouquet_notes (el id es el de la fecha especial). */
export const toBouquetNote = (r: Row): BouquetNote | null =>
  normalizeBouquetNote({ dayId: r.id, place: r.place ?? "", time: r.time_text ?? "", message: r.message ?? "" });

const ACTIVITY_DEVICE_KINDS = new Set(["phone", "tablet", "computer"]);

export const toActivitySession = (r: Row): ActivitySession => {
  const d = (r.device as Record<string, unknown> | null) ?? {};
  const kind = str(d.kind, "computer");
  return {
    id: str(r.id),
    userId: str(r.user_id),
    startedAt: str(r.started_at),
    lastSeenAt: str(r.last_seen_at),
    activeSeconds: num(r.active_seconds),
    pages: num(r.pages),
    device: {
      kind: (ACTIVITY_DEVICE_KINDS.has(kind) ? kind : "computer") as ActivityDevice["kind"],
      os: str(d.os, "Otro"),
      browser: str(d.browser, "Otro"),
      installed: d.installed === true,
    },
  };
};

export const toPageView = (r: Row): PageView => ({
  id: str(r.id),
  sessionId: str(r.session_id),
  userId: str(r.user_id),
  path: str(r.path),
  section: str(r.section, "otra") as PageView["section"],
  startedAt: str(r.started_at),
  seconds: num(r.seconds),
});

const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);

/** Lista con sus miembros embebidos (todo_list_members(user_id)). */
export const toTodoList = (r: Row): TodoList => ({
  id: str(r.id),
  ownerId: str(r.owner_id),
  title: str(r.title),
  description: str(r.description),
  emoji: str(r.emoji, "📝"),
  dueOn: strOrNull(r.due_on),
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
  memberIds: rows(r.todo_list_members).map((m) => str(m.user_id)).filter(Boolean),
});

export const toTodoItem = (r: Row): TodoItem => ({
  id: str(r.id),
  listId: str(r.list_id),
  parentId: strOrNull(r.parent_id),
  title: str(r.title),
  description: str(r.description),
  dueOn: strOrNull(r.due_on),
  assigneeId: strOrNull(r.assignee_id),
  startedAt: strOrNull(r.started_at),
  startedBy: strOrNull(r.started_by),
  doneAt: strOrNull(r.done_at),
  doneBy: strOrNull(r.done_by),
  doneDueOn: strOrNull(r.done_due_on),
  position: num(r.position),
  createdBy: strOrNull(r.created_by),
  createdAt: str(r.created_at),
});

export const toTodoMaterial = (r: Row): TodoMaterial => ({
  id: str(r.id),
  itemId: str(r.item_id),
  name: str(r.name),
  quantity: str(r.quantity),
  isReady: r.is_ready === true,
  position: num(r.position),
});

export const toTodoImage = (r: Row): TodoImage => ({
  id: str(r.id),
  itemId: str(r.item_id),
  listId: str(r.list_id),
  path: str(r.path),
  thumbPath: str(r.thumb_path),
  width: numOrNull(r.width),
  height: numOrNull(r.height),
  createdBy: strOrNull(r.created_by),
  createdAt: str(r.created_at),
});

export const toDedication = (r: Row): Dedication => ({
  id: str(r.id),
  authorId: str(r.author_id),
  recipientId: strOrNull(r.recipient_id),
  title: str(r.title),
  message: str(r.message),
  emoji: str(r.emoji, "💌"),
  dedicatedOn: str(r.dedicated_on),
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
});

export const toDedicationPhoto = (r: Row): DedicationPhoto => ({
  id: str(r.id),
  dedicationId: str(r.dedication_id),
  path: str(r.path),
  thumbPath: str(r.thumb_path),
  width: numOrNull(r.width),
  height: numOrNull(r.height),
  position: num(r.position),
  createdAt: str(r.created_at),
});

export const toDedicationView = (r: Row): DedicationView => ({
  dedicationId: str(r.dedication_id),
  userId: str(r.user_id),
  firstSeenAt: str(r.first_seen_at),
  lastSeenAt: str(r.last_seen_at),
});

export const toDedicationSong = (r: Row): DedicationSong => {
  const source = str(r.source);
  return {
    id: str(r.id),
    dedicationId: str(r.dedication_id),
    title: str(r.title),
    artist: str(r.artist),
    note: str(r.note),
    source: ((SONG_SOURCES as readonly string[]).includes(source) ? source : "link") as SongSource,
    url: strOrNull(r.url),
    audioPath: strOrNull(r.audio_path),
    position: num(r.position),
    createdAt: str(r.created_at),
  };
};

// --- reproductor de música -----------------------------------------------------

export const toMusicPlaylist = (r: Row): MusicPlaylist => ({
  id: str(r.id),
  ownerId: str(r.owner_id),
  name: str(r.name),
  emoji: str(r.emoji) || "🎧",
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
});

export const toMusicPlaylistSong = (r: Row): MusicPlaylistSong => {
  const source = str(r.source);
  return {
    id: str(r.id),
    playlistId: str(r.playlist_id),
    title: str(r.title),
    artist: str(r.artist),
    source: ((MUSIC_SOURCES as readonly string[]).includes(source) ? source : "link") as MusicSource,
    url: str(r.url),
    artworkUrl: strOrNull(r.artwork_url),
    durationSec: typeof r.duration_sec === "number" ? r.duration_sec : null,
    position: num(r.position),
    createdAt: str(r.created_at),
  };
};
