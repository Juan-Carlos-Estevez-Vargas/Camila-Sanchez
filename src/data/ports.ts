/**
 * Puertos (interfaces) de la capa de datos — arquitectura hexagonal.
 *
 * La UI sólo conoce estas interfaces. Hay dos adaptadores:
 *   - data/supabase: producción (Postgres + RLS, Auth, Storage, Realtime).
 *   - data/demo:     todo en el navegador, para probar sin backend.
 * La fábrica de data/backend.ts elige uno al arrancar (patrón Strategy).
 */
import type { AuditFilters } from "@/domain/audit";
import type { ActivityFilters, ActivitySummary } from "@/domain/activity";
import type {
  ActivityDevice, ActivitySection, ActivitySession, AppNotification, AuditEntry, ChatContact, ChatConversation, ChatMessage, ChatParticipant, ChatPerson, ChatPresence, ImportantDate, Interruption, Invitation, InvitableRole,
  Milestone, Note, NoteKind, PageView, PermissionDefinition, Photo, PhotoUrls, Profile, Role, RolePermission,
  Section, SessionUser, SiteSettings, TaskStatus, TodoImage, TodoItem, TodoList, TodoListDetail, TodoListSummary, TodoMaterial, Uuid,
  Dedication, DedicationPhoto, DedicationSong, DedicationWithMedia,
} from "@/domain/types";
import type { LegalConsent } from "@/domain/legal";
import type { MusicPlaylist, MusicPlaylistSong, MusicPlaylistWithSongs, MusicSearchResult, MusicTrack } from "@/domain/music";
import type { BouquetNote } from "@/domain/bouquets";
import type { SpecialDayId } from "@/domain/specialDays";

export type Unsubscribe = () => void;

export interface AuthGateway {
  getSession(): Promise<SessionUser | null>;
  onChange(listener: (user: SessionUser | null) => void): Unsubscribe;
  /**
   * remember=false: la sesión vive sólo en esta pestaña y termina al cerrarla.
   * captchaToken: respuesta del CAPTCHA (Turnstile) cuando está activado.
   */
  signInWithPassword(email: string, password: string, options?: { remember?: boolean; captchaToken?: string }): Promise<void>;
  sendMagicLink(email: string, options?: { captchaToken?: string }): Promise<void>;
  /** Correo con un enlace a /recuperar. */
  sendPasswordReset(email: string, options?: { captchaToken?: string }): Promise<void>;
  /** Abre la sesión de recuperación con el token del enlace (un solo uso). */
  verifyRecovery(tokenHash: string): Promise<void>;
  /** signOutOthers=true cierra las sesiones de los demás dispositivos. */
  updatePassword(password: string, options?: { signOutOthers?: boolean }): Promise<void>;
  /** everywhere=true también revoca las sesiones de los demás dispositivos. */
  signOut(options?: { everywhere?: boolean }): Promise<void>;

  /**
   * Verificación en dos pasos (opcional, cada persona la activa en Mi cuenta).
   * `pending`: entró con contraseña o enlace pero falta el código de la app;
   * mientras tanto la base de datos no le entrega nada.
   */
  twoStepStatus(): Promise<TwoStepStatus>;
  /** Empieza a activarla: secreto y enlace otpauth:// para el QR. */
  startTwoStep(): Promise<TwoStepEnrollment>;
  /** Termina de activarla con el primer código de la app. */
  confirmTwoStep(factorId: string, code: string): Promise<void>;
  /** Abandona una activación a medias. */
  cancelTwoStep(factorId: string): Promise<void>;
  /** Segundo paso al entrar: el código de la app. */
  verifyTwoStep(code: string): Promise<void>;
  /** La desactiva (pide un código de la app para confirmar). */
  disableTwoStep(code: string): Promise<void>;
}

export interface TwoStepStatus {
  enabled: boolean;
  pending: boolean;
}

export interface TwoStepEnrollment {
  factorId: string;
  /** En base32, para escribirlo a mano si no se puede escanear. */
  secret: string;
  /** otpauth://… (se convierte en el código QR). */
  uri: string;
}

export type ReorderableTable = "sections" | "photos" | "milestones";

export interface ContentRepository {
  getSettings(): Promise<SiteSettings>;
  updateSettings(patch: Partial<Omit<SiteSettings, "updatedAt">>): Promise<SiteSettings>;

  listSections(): Promise<Section[]>;
  saveSection(section: Omit<Section, "id"> & { id?: Uuid }): Promise<Section>;
  deleteSection(id: Uuid): Promise<void>;

  listMilestones(): Promise<Milestone[]>;
  saveMilestone(milestone: Omit<Milestone, "id"> & { id?: Uuid }): Promise<Milestone>;
  deleteMilestone(id: Uuid): Promise<void>;

  listDates(): Promise<ImportantDate[]>;
  saveDate(date: Omit<ImportantDate, "id"> & { id?: Uuid }): Promise<ImportantDate>;
  deleteDate(id: Uuid): Promise<void>;

  /**
   * "active": las que me tocan ahora (salen al abrir la página).
   * "received": todas las que ya me llegaron, aunque ya las viera o vencieran
   * (Cajita → Recibidas).
   * "all": las que yo preparé (panel).
   */
  listInterruptions(scope: "active" | "received" | "all"): Promise<Interruption[]>;
  saveInterruption(item: Omit<Interruption, "id" | "createdBy"> & { id?: Uuid }): Promise<Interruption>;
  deleteInterruption(id: Uuid): Promise<void>;
  markInterruptionSeen(id: Uuid): Promise<void>;
  listSeenInterruptions(): Promise<Uuid[]>;

  reorder(table: ReorderableTable, orderedIds: Uuid[]): Promise<void>;

  /**
   * Las notitas del ramo de cada fecha especial (lugar, hora, mensaje). Sólo
   * con sesión: un anónimo recibe una lista vacía. Sólo theme.manage las guarda.
   */
  listBouquetNotes(): Promise<BouquetNote[]>;
  saveBouquetNote(note: BouquetNote): Promise<BouquetNote>;
}

export interface UploadedImage {
  storagePath: string;
  thumbPath: string;
}

export interface PhotoRepository {
  list(): Promise<Photo[]>;
  save(photo: Omit<Photo, "id" | "createdAt"> & { id?: Uuid }): Promise<Photo>;
  delete(photo: Photo): Promise<void>;
  /** Sube el archivo optimizado (foto o video) y su miniatura (de un video, su portada). */
  upload(full: Blob, thumb: Blob, extension: string, thumbExtension?: string): Promise<UploadedImage>;
  /**
   * Cambia el archivo de una foto (mal cargada o de poca calidad) por otro y
   * conserva todo lo demás: texto, fecha, orden y los hitos que la usan.
   */
  replace(photo: Photo, image: ReplacementImage): Promise<Photo>;
  /** URLs listas para <img>, resueltas en lote (una petición). */
  resolveUrls(photos: Photo[]): Promise<Map<Uuid, PhotoUrls>>;
  /**
   * URLs que ya están en el dispositivo, sin esperar a la red (pueden estar
   * vencidas si el service worker tiene la foto guardada). Sirven para pintar
   * enseguida mientras `resolveUrls` trae las frescas.
   */
  cachedUrls(photos: Photo[]): Map<Uuid, PhotoUrls>;
}

export interface MessagingRepository {
  listNotes(): Promise<Note[]>;
  sendNote(note: { recipientId: Uuid; kind: NoteKind; title: string; body: string }): Promise<Note>;
  markNoteRead(id: Uuid): Promise<void>;
  deleteNote(id: Uuid): Promise<void>;

  /** Mensajes de una conversación, del más viejo al más nuevo. */
  listChat(conversationId: Uuid, options?: { before?: string; limit?: number }): Promise<ChatMessage[]>;
  /** Envía texto, una foto (con pie opcional) o un sticker. */
  sendChat(conversationId: Uuid, body: string, options?: ChatSendOptions): Promise<ChatMessage>;
  /** URLs firmadas (o locales en demo) de las fotos del chat, por ruta. */
  resolveChatImages(paths: string[]): Promise<Map<string, string>>;
  /** Cambia el texto de un mensaje propio (los primeros 15 minutos). */
  editChat(id: Uuid, body: string): Promise<void>;
  /** Borra un mensaje propio para todos (queda «Se eliminó este mensaje»). */
  deleteChat(id: Uuid): Promise<void>;
  /** Borra un mensaje sólo para mí. */
  hideChat(id: Uuid): Promise<void>;
  /** Pone, cambia (emoji) o quita (null) mi reacción. */
  reactChat(id: Uuid, emoji: string | null): Promise<void>;
  /** Busca texto en una conversación (los más nuevos primero). */
  searchChat(conversationId: Uuid, query: string): Promise<ChatMessage[]>;
  /** Última conexión y vistos de quienes comparten algún chat conmigo. */
  listChatPresence(): Promise<ChatPresence[]>;
  /** Avisa de que sigo conectado; con `read`, además, que leí el chat hasta ahora. */
  touchChatPresence(options?: { read?: boolean }): Promise<void>;

  /** Mi bandeja de conversaciones. */
  listConversations(): Promise<ChatConversation[]>;
  /** Vistos y «escribiendo…» de una conversación. */
  listParticipants(conversationId: Uuid): Promise<ChatParticipant[]>;
  /** Dejo constancia de que leí la conversación hasta ahora. */
  markConversationRead(conversationId: Uuid): Promise<void>;
  /** «Estoy escribiendo» (la app lo manda cada pocos segundos mientras tecleo). */
  sendTyping(conversationId: Uuid): Promise<void>;
  /** Fijar, archivar, silenciar o vaciar un chat (sólo para mí). */
  updateConversation(conversationId: Uuid, patch: ConversationPatch): Promise<void>;
  /** Abre (o crea) el chat directo con un contacto. */
  openDirectChat(userId: Uuid): Promise<Uuid>;

  /** Personas con quien chatear (por nombre). */
  searchPeople(query: string): Promise<ChatPerson[]>;
  /** Mis solicitudes (enviadas y recibidas) y mis contactos. */
  listContacts(): Promise<ChatContact[]>;
  /** Manda una solicitud; si la otra persona ya me había mandado una, queda aceptada. */
  requestContact(userId: Uuid, message?: string): Promise<"pending" | "accepted">;
  /** Acepta (devuelve el id del chat) o rechaza (null) una solicitud recibida. */
  respondContact(contactId: Uuid, accept: boolean): Promise<Uuid | null>;
  /** Cancela mi solicitud o deja de ser contacto. */
  removeContact(userId: Uuid): Promise<void>;
  blockUser(userId: Uuid): Promise<void>;
  unblockUser(userId: Uuid): Promise<void>;
  /** A quiénes bloqueé. */
  listBlocked(): Promise<Uuid[]>;

  listNotifications(limit?: number): Promise<AppNotification[]>;
  markNotificationRead(id: Uuid): Promise<void>;
  markAllNotificationsRead(kind?: AppNotification["kind"]): Promise<void>;
  /** Aviso de prueba para mí (también llega al celular si tiene push). */
  sendTestNotification(): Promise<void>;
}

/** Foto ya optimizada lista para subir (al chat o a una tarea). */
/** Foto ya optimizada que reemplaza a otra. */
export interface ReplacementImage {
  full: Blob;
  thumb: Blob;
  extension: string;
  /** Extensión de la miniatura si difiere (la portada .webp de un video .mp4). */
  thumbExtension?: string;
  width: number;
  height: number;
  /** Huella SHA-256 del original (para saltar repetidas en próximas cargas). */
  sourceHash?: string | null;
}

export interface ChatImageUpload {
  full: Blob;
  thumb: Blob;
  extension: string;
  /** Extensión de la miniatura si difiere (la portada .webp de un video .mp4). */
  thumbExtension?: string;
  width: number;
  height: number;
}

export interface ConversationPatch {
  pinned?: boolean;
  archived?: boolean;
  muted?: boolean;
  /** Vaciar: lo anterior deja de mostrárseme. */
  clear?: boolean;
}

export interface ChatSendOptions {
  replyToId?: Uuid | null;
  image?: ChatImageUpload;
  sticker?: string;
}

export interface NewTodoListInput {
  title: string;
  description: string;
  emoji: string;
  dueOn: string | null;
  /** Con quién se comparte (quien la crea entra sola). */
  memberIds: Uuid[];
}

export type TodoListPatch = Partial<Pick<TodoList, "title" | "description" | "emoji" | "dueOn">>;

export type TodoItemInput = Partial<Pick<TodoItem, "title" | "description" | "dueOn" | "assigneeId" | "parentId">> & {
  id?: Uuid;
  listId: Uuid;
};

export type TodoMaterialInput = Partial<Pick<TodoMaterial, "name" | "quantity" | "isReady">> & {
  id?: Uuid;
  itemId: Uuid;
};

/**
 * Listas de cosas por hacer compartidas. Sólo sus miembros las ven; la base
 * de datos decide quién puede qué (RLS) y avisa a los demás.
 */
export interface ListsRepository {
  /** Mis listas con su avance, las más nuevas primero. */
  list(): Promise<TodoListSummary[]>;
  /** null si no existe o no soy miembro. */
  get(id: Uuid): Promise<TodoListDetail | null>;
  /** Crea la lista y suma a las personas elegidas. Devuelve su id. */
  create(input: NewTodoListInput): Promise<Uuid>;
  update(id: Uuid, patch: TodoListPatch): Promise<void>;
  /** Sólo quien la creó. Borra también sus tareas y fotos. */
  remove(id: Uuid): Promise<void>;
  addMember(listId: Uuid, userId: Uuid): Promise<void>;
  /** Sacar a alguien (quien la creó) o salirse (cualquiera). */
  removeMember(listId: Uuid, userId: Uuid): Promise<void>;

  saveItem(item: TodoItemInput): Promise<TodoItem>;
  /** Pendiente, en progreso o hecha. Las fechas y quién lo hizo los pone la base. */
  setItemStatus(id: Uuid, status: TaskStatus): Promise<void>;
  /** Borra la tarea, sus subtareas, materiales y fotos. */
  deleteItem(id: Uuid): Promise<void>;

  saveMaterial(material: TodoMaterialInput): Promise<TodoMaterial>;
  deleteMaterial(id: Uuid): Promise<void>;

  addImage(listId: Uuid, itemId: Uuid, image: ChatImageUpload): Promise<TodoImage>;
  deleteImage(image: TodoImage): Promise<void>;
  /** URLs firmadas (o locales en demo) de las fotos, por ruta. */
  resolveImages(paths: string[]): Promise<Map<string, string>>;
}

export interface DedicationInput {
  /** null = para todas las personas que usan dedicatorias. */
  recipientId: Uuid | null;
  title: string;
  message: string;
  emoji: string;
  dedicatedOn: string;
}

/** Canción con enlace (YouTube, Spotify u otro). */
export interface SongLinkInput {
  id?: Uuid;
  dedicationId: Uuid;
  title: string;
  artist: string;
  note: string;
  /** Sólo al crearla; después el enlace también se puede cambiar. */
  url: string;
}

/** Archivo de audio para subir como canción. */
export interface SongAudioInput {
  dedicationId: Uuid;
  title: string;
  artist: string;
  note: string;
  file: Blob;
  /** Extensión con la que se guarda (domain/songs.ts → audioExtension). */
  extension: string;
}

export type SongPatch = Partial<Pick<DedicationSong, "title" | "artist" | "note" | "url">>;

/**
 * Dedicatorias: un mensaje con fotos y canciones para alguien (o para todos).
 * Sólo las ve quien la escribió y a quien va dirigida; sólo quien la escribió
 * la cambia. La base de datos lo vuelve a comprobar (RLS) y avisa.
 */
export interface DedicationsRepository {
  /** Todas las que puedo ver, con sus fotos y canciones. */
  list(): Promise<DedicationWithMedia[]>;
  /** null si no existe o no la puedo ver. */
  get(id: Uuid): Promise<DedicationWithMedia | null>;
  create(input: DedicationInput): Promise<Dedication>;
  update(id: Uuid, patch: Partial<DedicationInput>): Promise<Dedication>;
  /** Borra también sus fotos y canciones (y los archivos). */
  remove(id: Uuid): Promise<void>;

  addPhoto(dedicationId: Uuid, image: ChatImageUpload): Promise<DedicationPhoto>;
  deletePhoto(photo: DedicationPhoto): Promise<void>;
  /** Cambia el archivo de una foto y la deja en el mismo lugar. */
  replacePhoto(photo: DedicationPhoto, image: ChatImageUpload): Promise<DedicationPhoto>;

  addSong(input: SongLinkInput): Promise<DedicationSong>;
  addAudioSong(input: SongAudioInput): Promise<DedicationSong>;
  updateSong(id: Uuid, patch: SongPatch): Promise<DedicationSong>;
  deleteSong(song: DedicationSong): Promise<void>;
  /** Nuevo orden de las canciones de una dedicatoria. */
  reorderSongs(dedicationId: Uuid, orderedIds: Uuid[]): Promise<void>;

  /** Anota que quien tiene la sesión la abrió (no cuenta si la escribió). */
  markSeen(dedicationId: Uuid): Promise<void>;

  /** URLs firmadas (o locales en demo) de fotos y audios, por ruta. */
  resolveMedia(paths: string[]): Promise<Map<string, string>>;
}

/**
 * El reproductor de música: buscar canciones y las playlists propias. Cada
 * persona sólo ve y cambia las suyas (RLS en la base de datos).
 */
export interface MusicRepository {
  /** Canciones para la búsqueda (YouTube si hay clave; si no, iTunes con 30 s). */
  search(query: string): Promise<MusicSearchResult>;
  /** Mis playlists con sus canciones. */
  listPlaylists(): Promise<MusicPlaylistWithSongs[]>;
  createPlaylist(input: { name: string; emoji: string }): Promise<MusicPlaylist>;
  updatePlaylist(id: Uuid, patch: Partial<{ name: string; emoji: string }>): Promise<MusicPlaylist>;
  /** Borra también sus canciones. */
  deletePlaylist(id: Uuid): Promise<void>;
  addSong(playlistId: Uuid, track: MusicTrack): Promise<MusicPlaylistSong>;
  removeSong(id: Uuid): Promise<void>;
  /** Nuevo orden de las canciones de una playlist. */
  reorderSongs(playlistId: Uuid, orderedIds: Uuid[]): Promise<void>;
}

export type MyProfilePatch = Partial<Pick<Profile, "displayName" | "avatarEmoji" | "bio" | "birthday">>;

export interface NewUserInput {
  email: string;
  displayName: string;
  role: Role;
  /** Si se omite se envía una invitación por correo. */
  password?: string;
}

export interface UserRepository {
  getProfile(id: Uuid): Promise<Profile | null>;
  listProfiles(): Promise<Profile[]>;
  updateProfile(id: Uuid, patch: Partial<Pick<Profile, "displayName" | "avatarUrl" | "role" | "isActive">>): Promise<Profile>;
  /** Colores propios de quien tiene la sesión (null = volver a los de la página). */
  updateMyColors(colors: Profile["themeColors"]): Promise<Profile>;
  /** Nombre, icono, frase y cumpleaños de quien tiene la sesión. */
  updateMyProfile(patch: MyProfilePatch): Promise<Profile>;
  /** Sube la foto de perfil (o la quita con null) y borra la anterior. */
  setMyAvatar(image: ChatImageUpload | null): Promise<Profile>;
  /** URLs firmadas (o locales en demo) de fotos de perfil, por ruta. */
  resolveAvatars(paths: string[]): Promise<Map<string, string>>;
  myPermissions(): Promise<string[]>;
  listPermissions(): Promise<PermissionDefinition[]>;
  listRolePermissions(): Promise<RolePermission[]>;
  setRolePermission(role: Role, permission: string, granted: boolean): Promise<void>;
  createUser(input: NewUserInput): Promise<void>;
  deleteUser(id: Uuid): Promise<void>;
  /** Token para un enlace de recuperación de contraseña, sin enviar correo. */
  createRecoveryLink(id: Uuid): Promise<string>;
  /** Quiénes tienen activada la verificación en dos pasos. */
  listTwoStepUsers(): Promise<Uuid[]>;
  /** Se la quita a alguien que perdió el celular (vuelve a entrar sólo con su contraseña). */
  resetTwoStep(id: Uuid): Promise<void>;
  /** Una página del registro con los filtros aplicados y el total que cumple esos filtros. */
  listAudit(query: AuditQuery): Promise<AuditPage>;
}

export interface AuditQuery extends AuditFilters {
  page: number;
  pageSize: number;
  /** Por fecha: "desc" (más recientes primero, por defecto) o "asc". */
  order?: "asc" | "desc";
}

export interface AuditPage {
  entries: AuditEntry[];
  /** Cuántos registros cumplen los filtros, para calcular las páginas. */
  total: number;
}

/** Un latido de actividad que manda la app mientras alguien la usa. */
export interface ActivityPing {
  /** Identificador de la visita (lo genera el navegador y dura la visita). */
  sessionId: Uuid;
  /** Identificador de la página abierta (uno nuevo por cada navegación). */
  viewId: Uuid;
  device: ActivityDevice;
  /** Ruta ya limpia (sin identificadores); el chat llega como "/chat". */
  path: string;
  section: ActivitySection;
  /** Segundos con la app a la vista desde el latido anterior. */
  deltaSeconds: number;
}

export interface SessionQuery extends ActivityFilters {
  page: number;
  pageSize: number;
  order?: "asc" | "desc";
}

export interface SessionPage {
  sessions: ActivitySession[];
  total: number;
}

/**
 * Seguimiento de actividad para el administrador: cuándo entra cada persona,
 * qué mira, cuánto tiempo y desde qué dispositivo. Nunca el contenido de los
 * mensajes ni lo que escribe. No se le muestra ningún aviso a nadie dentro de
 * la app; sólo lo lee quien tiene el permiso audit.view.
 */
export interface ActivityRepository {
  /** La app avisa, cada pocos segundos, de la página que tiene a la vista. */
  track(ping: ActivityPing): Promise<void>;
  /** Totales (visitas, tiempo, por sección) con los filtros de la auditoría. */
  summary(filters: ActivityFilters): Promise<ActivitySummary>;
  /** Una página de visitas, de la más reciente a la más antigua. */
  listSessions(query: SessionQuery): Promise<SessionPage>;
  /** Las páginas que se abrieron en una visita, en orden. */
  sessionPages(sessionId: Uuid): Promise<PageView[]>;
  /**
   * Las veces que se abrió el ramo de flores (páginas de la sección «ramo»),
   * de la más reciente a la más antigua, con los mismos filtros.
   */
  bouquetViews(filters: ActivityFilters & { limit?: number; dayId?: SpecialDayId }): Promise<PageView[]>;
}

export interface CreatedInvitation {
  invitation: Invitation;
  /** Token en claro: sólo existe en este momento, para armar el enlace. */
  token: string;
}

export interface RedeemInvitationInput {
  token: string;
  email: string;
  password: string;
  displayName: string;
  /** Respuesta del CAPTCHA (Turnstile) cuando está activado. */
  captchaToken?: string;
}

export interface InvitationRepository {
  list(): Promise<Invitation[]>;
  create(input: { role: InvitableRole; note: string; expiresInHours: number }): Promise<CreatedInvitation>;
  revoke(id: Uuid): Promise<void>;
  /** Público: ¿sirve todavía este enlace? (no lo consume). */
  check(token: string): Promise<{ valid: boolean; role?: InvitableRole }>;
  /** Público: crea la cuenta y consume el enlace. */
  redeem(input: RedeemInvitationInput): Promise<void>;
}

export type RealtimeTable =
  | "site_settings" | "sections" | "photos" | "milestones" | "important_dates"
  | "interruptions" | "notes" | "chat_messages" | "chat_reads" | "notifications"
  | "chat_contacts" | "chat_participants" | "chat_reactions" | "chat_hidden_messages"
  | "todo_lists" | "todo_list_members" | "todo_items" | "todo_materials" | "todo_item_images"
  | "dedications" | "dedication_photos" | "dedication_songs" | "dedication_views"
  | "activity_sessions" | "activity_page_views" | "bouquet_notes"
  | "music_playlists" | "music_playlist_songs";

export interface RealtimeChange<T = Record<string, unknown>> {
  table: RealtimeTable;
  type: "INSERT" | "UPDATE" | "DELETE";
  record: T | null;
  old: Partial<T> | null;
}

export interface RealtimeGateway {
  subscribe(tables: RealtimeTable[], listener: (change: RealtimeChange) => void): Unsubscribe;
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
}

export interface PushRepository {
  register(subscription: PushSubscriptionInput): Promise<void>;
  unregister(endpoint: string): Promise<void>;
}

/** Aceptaciones de los términos y la política de privacidad (prueba del consentimiento). */
export interface LegalRepository {
  /** Las que dio quien tiene la sesión. */
  myConsents(): Promise<LegalConsent[]>;
  /** Registra que quien tiene la sesión acepta esta versión. */
  accept(version: string): Promise<void>;
}

/** Agregado con todos los puertos: lo que la app recibe por contexto. */
export interface Backend {
  readonly mode: "supabase" | "demo";
  readonly auth: AuthGateway;
  readonly content: ContentRepository;
  readonly photos: PhotoRepository;
  readonly messaging: MessagingRepository;
  readonly lists: ListsRepository;
  readonly dedications: DedicationsRepository;
  readonly music: MusicRepository;
  readonly users: UserRepository;
  readonly activity: ActivityRepository;
  readonly invitations: InvitationRepository;
  readonly realtime: RealtimeGateway;
  readonly push: PushRepository;
  readonly legal: LegalRepository;
}
