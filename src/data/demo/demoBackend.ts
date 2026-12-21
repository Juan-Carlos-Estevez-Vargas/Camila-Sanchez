/**
 * Adaptador "demo": implementa los mismos puertos que Supabase pero guarda
 * todo en el navegador (localStorage + IndexedDB para las imágenes).
 *
 * - Sirve para probar la app sin crear ninguna cuenta.
 * - Emula las reglas importantes del backend (permisos, notificaciones,
 *   auditoría) para que el comportamiento sea el mismo.
 * - Cada pestaña puede tener su propia sesión (sessionStorage) y los cambios
 *   viajan entre pestañas con BroadcastChannel, así se puede probar el chat
 *   abriendo una pestaña como Juan y otra como Camila.
 */
import { normalizeEffects } from "@/domain/defaults";
import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { AccessPolicy, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, type Permission } from "@/domain/permissions";
import { MAX_TASK_IMAGES, nextDueOf, progressOf, taskStatusOf } from "@/domain/lists";
import { sanitizeColors } from "@/domain/palettes";
import { isSurpriseFor, isSurpriseLive, isSurpriseReceived } from "@/domain/surprises";
import { matchesAudit } from "@/domain/audit";
import { matchesActivity, summarizeActivity } from "@/domain/activity";
import { normalizeBouquetNote, type BouquetNote } from "@/domain/bouquets";
import { AppError } from "@/core/errors";
import {
  expiryFromNow, generateInviteToken, hashInviteToken, invitationStatus, isInviteToken, MIN_PASSWORD_LENGTH,
} from "@/domain/invitations";
import { RECOVERY_LINK_HOURS } from "@/domain/recovery";
import { generateSecret, otpauthUri, verifyTotp } from "@/domain/totp";
import { DEFAULT_TITLE } from "@/core/seo";
import type {
  ActivitySession, AppNotification, AuditEntry, ImportantDate, Interruption, Invitation, Milestone, Note, PageView,
  PermissionDefinition, Photo, PhotoUrls, Profile, Role, RolePermission, Section, SessionUser,
  SiteSettings, TodoImage, TodoItem, TodoList, TodoMaterial, Uuid,
} from "@/domain/types";
import type { Backend, ListsRepository, RealtimeChange, RealtimeTable } from "@/data/ports";
import { createDemoChat, seedDemoChat, upgradeDemoChat, type DemoChatState } from "./demoChat";
import { createDemoDedications, dropDemoMedia, type DemoDedicationsState } from "./demoDedications";
import { createDemoMusic, type DemoMusicState } from "./demoMusic";
import { SEED_DATES, SEED_MILESTONES, SEED_PHOTOS, SEED_SECTIONS, SEED_SETTINGS } from "./seed";
import { SEED_TRANSLATIONS } from "./seedTranslations";

// Cambia de versión cuando cambian los datos de fábrica (tema, permisos...).
const STORAGE_KEY = "love-demo-v3";
const REVISION_KEY = "love-demo-rev";
const SESSION_KEY = "love-demo-session";
/** Id de quien ya escribió el código de la verificación en dos pasos en esta pestaña. */
const SESSION_AAL2_KEY = "love-demo-session-aal2";
const CHANNEL = "love-demo";

export const DEMO_ACCOUNTS = [
  { email: "juan@demo.local", password: "demo1234", displayName: "Juan", role: "super_admin" as Role },
  { email: "camila@demo.local", password: "demo1234", displayName: "Camila", role: "editor" as Role },
  // Para probar la búsqueda y las solicitudes del chat.
  { email: "valentina@demo.local", password: "demo1234", displayName: "Valentina", role: "viewer" as Role },
];

interface DemoUser extends Profile {
  email: string;
  password: string;
  /** Secreto de la verificación en dos pasos (base32), si la activó. */
  twoStepSecret?: string | null;
}

interface DemoInvitation extends Invitation {
  tokenHash: string;
}

interface DemoRecovery {
  tokenHash: string;
  userId: Uuid;
  expiresAt: string;
}

interface DemoState extends Omit<DemoChatState, "users" | "notifications">, DemoDedicationsState, DemoMusicState {
  settings: SiteSettings;
  sections: Section[];
  photos: Photo[];
  milestones: Milestone[];
  dates: ImportantDate[];
  interruptions: Interruption[];
  interruptionViews: Record<Uuid, Uuid[]>;
  notes: Note[];
  notifications: AppNotification[];
  todoLists: TodoList[];
  todoItems: TodoItem[];
  todoMaterials: TodoMaterial[];
  todoImages: TodoImage[];
  users: DemoUser[];
  invitations: DemoInvitation[];
  recoveries: DemoRecovery[];
  rolePermissions: RolePermission[];
  audit: AuditEntry[];
  activitySessions: ActivitySession[];
  activityViews: PageView[];
  /** Las notitas del ramo de cada fecha (tabla bouquet_notes). */
  bouquetNotes: BouquetNote[];
}

const PERMISSION_DESCRIPTIONS: Record<Permission, string> = {
  "site.view": "Ver el sitio cuando es privado",
  "content.edit": "Editar textos, tarjetas, hitos y animaciones de secciones",
  "photos.manage": "Subir, mover, editar y borrar fotos",
  "dates.manage": "Gestionar fechas importantes y contadores",
  "interruptions.manage": "Crear interrupciones (sorpresas emergentes)",
  "notes.send": "Enviar notitas a la cajita de mensajes",
  "chat.use": "Usar el chat",
  "lists.use": "Crear listas de cosas por hacer y compartirlas",
  "dedications.use": "Escribir dedicatorias con fotos y canciones y escuchar la playlist",
  "sections.manage": "Crear, ordenar y ocultar secciones",
  "theme.manage": "Cambiar colores, tipografías, efectos y animaciones",
  "settings.manage": "Configuración general del sitio",
  "users.manage": "Gestionar usuarios, roles y permisos",
  "audit.view": "Ver el registro de auditoría",
};

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

function initialState(): DemoState {
  const state = baseState();
  const [juan, camila, guest] = state.users;
  seedDemoChat(state, juan!.id, camila!.id, guest?.id);
  return state;
}

/** Las cuentas de la demo existen desde antes de las novedades (para verlas al entrar). */
const DEMO_ACCOUNTS_SINCE = "2026-10-15T12:00:00.000Z";

function baseState(): DemoState {
  return {
    settings: { ...SEED_SETTINGS, translations: SEED_TRANSLATIONS.settings },
    sections: SEED_SECTIONS.map((s) => ({ ...s, id: uuid(), translations: SEED_TRANSLATIONS.sections[s.kind] ?? {} }) as Section),
    photos: SEED_PHOTOS.map((p) => ({ ...p, id: uuid() })),
    milestones: SEED_MILESTONES.map((m) => ({ ...m, id: uuid(), translations: SEED_TRANSLATIONS.milestones[m.title] ?? {} })),
    dates: SEED_DATES.map((d) => ({ ...d, id: uuid(), translations: SEED_TRANSLATIONS.dates[d.title] ?? {} })),
    interruptions: [],
    interruptionViews: {},
    notes: [],
    chat: [],
    chatReads: [],
    chatConversations: [],
    chatParticipants: [],
    chatContacts: [],
    chatBlocks: [],
    chatReactions: [],
    chatHidden: [],
    notifications: [],
    todoLists: [],
    todoItems: [],
    todoMaterials: [],
    todoImages: [],
    dedications: [],
    dedicationPhotos: [],
    dedicationSongs: [],
    dedicationViews: [],
    musicPlaylists: [],
    musicPlaylistSongs: [],
    users: DEMO_ACCOUNTS.map((a) => ({
      id: uuid(), email: a.email, password: a.password, displayName: a.displayName,
      role: a.role, isActive: true, avatarUrl: null, createdAt: DEMO_ACCOUNTS_SINCE, themeColors: null,
      avatarPath: null, avatarEmoji: null, bio: "", birthday: null,
    })),
    invitations: [],
    recoveries: [],
    rolePermissions: (["editor", "viewer"] as const).flatMap((role) =>
      DEFAULT_ROLE_PERMISSIONS[role].map((permission) => ({ role, permission })),
    ),
    audit: [],
    activitySessions: [],
    activityViews: [],
    bouquetNotes: [],
  };
}

function safeStorage<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

class DemoDatabase {
  private current: DemoState;
  /** Revisión de los datos que tiene esta pestaña (cambia con cada escritura). */
  private revision: string | null;
  private readonly listeners = new Set<(change: RealtimeChange) => void>();
  private readonly channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;

  constructor() {
    this.current = this.load();
    this.revision = safeStorage(() => localStorage.getItem(REVISION_KEY), null);
    // Otra pestaña cambió algo: avisamos a los suscriptores (los datos se
    // releen solos al pedir `state`).
    this.channel?.addEventListener("message", (event: MessageEvent<RealtimeChange>) => {
      this.listeners.forEach((l) => l(event.data));
    });
  }

  /**
   * Datos al día. Si otra pestaña escribió desde la última lectura se releen
   * antes de usarlos, así una pestaña nunca pisa lo que guardó la otra.
   */
  get state(): DemoState {
    const revision = safeStorage(() => localStorage.getItem(REVISION_KEY), null);
    if (revision !== this.revision) {
      this.current = this.load();
      this.revision = revision;
    }
    return this.current;
  }

  set state(value: DemoState) {
    this.current = value;
  }

  private load(): DemoState {
    const raw = safeStorage(() => localStorage.getItem(STORAGE_KEY), null);
    if (raw) {
      try {
        const stored = JSON.parse(raw) as DemoState;
        const state = { ...baseState(), ...stored };
        // Datos de antes de la app de chat: la sala pasa a ser una conversación.
        upgradeDemoChat(state);
        // Datos de antes de la fecha de fin (migración 026).
        state.settings = { ...state.settings, relationshipEnd: state.settings.relationshipEnd ?? null };
        // Datos de antes de las dedicatorias: el permiso nuevo, como en la migración 022.
        if (!Array.isArray(stored.dedications)) {
          for (const role of ["editor", "viewer"] as const) {
            if (!state.rolePermissions.some((rp) => rp.role === role && rp.permission === PERMISSIONS.dedicationsUse)) {
              state.rolePermissions.push({ role, permission: PERMISSIONS.dedicationsUse });
            }
          }
        }
        return state;
      } catch {
        /* estado corrupto: se reinicia */
      }
    }
    const fresh = initialState();
    safeStorage(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh)), undefined);
    return fresh;
  }

  commit(change: Omit<RealtimeChange, "old"> & { old?: RealtimeChange["old"] }): void {
    const revision = uuid();
    safeStorage(() => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
      localStorage.setItem(REVISION_KEY, revision);
    }, undefined);
    this.revision = revision;
    const full: RealtimeChange = { old: null, ...change };
    // Copia "plana" para que BroadcastChannel pueda clonarla.
    const message = JSON.parse(JSON.stringify(full)) as RealtimeChange;
    this.channel?.postMessage(message);
    // Asíncrono, como un evento realtime real.
    queueMicrotask(() => this.listeners.forEach((l) => l(message)));
  }

  subscribe(listener: (change: RealtimeChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  reset(): void {
    this.state = initialState();
    this.commit({ table: "site_settings", type: "UPDATE", record: null });
  }
}

let db: DemoDatabase | null = null;
const database = () => (db ??= new DemoDatabase());

/** Reinicia la demo a los datos de fábrica. */
export function resetDemoData(): void {
  database().reset();
}

// --- sesión y permisos ------------------------------------------------------

const authListeners = new Set<(user: SessionUser | null) => void>();

/** Quien entró, haya escrito o no el código de la verificación en dos pasos. */
function signedInUser(): DemoUser | null {
  const id = safeStorage(() => sessionStorage.getItem(SESSION_KEY), null);
  return database().state.users.find((u) => u.id === id && u.isActive) ?? null;
}

/** ¿Falta el código? Mientras falte, la demo no le entrega nada (como la base de datos). */
function twoStepPending(user: DemoUser): boolean {
  return Boolean(user.twoStepSecret) && safeStorage(() => sessionStorage.getItem(SESSION_AAL2_KEY), null) !== user.id;
}

function sessionUser(): DemoUser | null {
  const user = signedInUser();
  return user && !twoStepPending(user) ? user : null;
}

function setSession(user: DemoUser | null, options?: { twoStepDone?: boolean }) {
  safeStorage(() => (user ? sessionStorage.setItem(SESSION_KEY, user.id) : sessionStorage.removeItem(SESSION_KEY)), undefined);
  safeStorage(() => (user && options?.twoStepDone ? sessionStorage.setItem(SESSION_AAL2_KEY, user.id) : sessionStorage.removeItem(SESSION_AAL2_KEY)), undefined);
  const value = user ? { id: user.id, email: user.email } : null;
  authListeners.forEach((l) => l(value));
}

/** Activaciones a medias (id del factor → persona y secreto), sólo en memoria. */
const pendingTwoStep = new Map<string, { userId: Uuid; secret: string }>();

async function checkTwoStepCode(user: DemoUser, code: string) {
  if (!user.twoStepSecret) throw new AppError("La verificación en dos pasos no está activada.");
  if (!(await verifyTotp(user.twoStepSecret, code))) throw new AppError("Invalid TOTP code entered");
}

function policyOf(user: DemoUser | null): AccessPolicy {
  if (!user) return AccessPolicy.anonymous();
  const perms = database().state.rolePermissions.filter((rp) => rp.role === user.role).map((rp) => rp.permission);
  return new AccessPolicy(user.role, perms);
}

function requireUser(): DemoUser {
  const user = sessionUser();
  if (!user) throw new AppError("Necesitas iniciar sesión.");
  return user;
}

function require(...permissions: Permission[]): DemoUser {
  const user = requireUser();
  if (!policyOf(user).canAny(...permissions)) throw new AppError("No tienes permiso para hacer esto.");
  return user;
}

function canViewSite(): boolean {
  return database().state.settings.isPublic || policyOf(sessionUser()).can(PERMISSIONS.siteView);
}

const delay = <T>(value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), 60));
const clone = <T>(value: T): T => structuredClone(value);

type CollectionKey = "sections" | "photos" | "milestones" | "dates" | "interruptions";
const TABLE_OF: Record<CollectionKey, RealtimeTable> = {
  sections: "sections", photos: "photos", milestones: "milestones",
  dates: "important_dates", interruptions: "interruptions",
};

function audit(action: AuditEntry["action"], table: string, recordId: string | null, oldData: unknown, newData: unknown) {
  const state = database().state;
  state.audit.unshift({
    id: (state.audit[0]?.id ?? 0) + 1,
    actorId: sessionUser()?.id ?? null,
    action, tableName: table, recordId,
    oldData: (oldData as Record<string, unknown>) ?? null,
    newData: (newData as Record<string, unknown>) ?? null,
    createdAt: nowIso(),
  });
  state.audit.length = Math.min(state.audit.length, 500);
}

/** Alta/edición genérica sobre una colección con auditoría y realtime. */
function upsertIn<T extends { id: Uuid }>(key: CollectionKey, item: Omit<T, "id"> & { id?: Uuid }): T {
  const list = database().state[key] as unknown as T[];
  const index = item.id ? list.findIndex((x) => x.id === item.id) : -1;
  const table = TABLE_OF[key];
  if (index >= 0) {
    const old = list[index]!;
    const updated = { ...old, ...item } as T;
    list[index] = updated;
    audit("UPDATE", table, updated.id, old, updated);
    database().commit({ table, type: "UPDATE", record: updated as never, old: old as never });
    return clone(updated);
  }
  const created = { ...item, id: item.id ?? uuid() } as T;
  list.push(created);
  audit("INSERT", table, created.id, null, created);
  database().commit({ table, type: "INSERT", record: created as never });
  return clone(created);
}

function removeFrom(key: CollectionKey, id: Uuid): void {
  const state = database().state;
  const list = state[key] as Array<{ id: Uuid }>;
  const old = list.find((x) => x.id === id);
  (state[key] as Array<{ id: Uuid }>) = list.filter((x) => x.id !== id);
  const table = TABLE_OF[key];
  audit("DELETE", table, id, old, null);
  database().commit({ table, type: "DELETE", record: null, old: { id } });
}

function notify(userId: Uuid, kind: AppNotification["kind"], title: string, body: string, link: string) {
  const n: AppNotification = { id: uuid(), userId, kind, title, body: body.slice(0, 140), link, readAt: null, createdAt: nowIso() };
  database().state.notifications.unshift(n);
  database().commit({ table: "notifications", type: "INSERT", record: n as never });
}

async function findPendingInvitation(token: string): Promise<DemoInvitation | null> {
  if (!isInviteToken(token)) return null;
  const hash = await hashInviteToken(token);
  const invitation = database().state.invitations.find((i) => i.tokenHash === hash);
  return invitation && invitationStatus(invitation) === "pending" ? invitation : null;
}

const NOTE_TITLES: Record<Note["kind"], string> = {
  apology: "te pide perdón 🥺", love: "te mandó amor 💌", surprise: "te dejó una sorpresa 🎁",
  note: "te dejó una notita ✉️", reminder: "te dejó una notita ✉️",
};

const objectUrls = new Map<string, string>();

/** URLs locales de imágenes guardadas en IndexedDB. */
async function localImageUrls(paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const path of new Set(paths)) {
    let url = objectUrls.get(path);
    if (!url) {
      const blob = await idbGet<Blob>(path);
      if (!blob) continue;
      url = URL.createObjectURL(blob);
      objectUrls.set(path, url);
    }
    result.set(path, url);
  }
  return result;
}

// --- listas compartidas (mismas reglas que la base de datos) -----------------

function listOf(id: Uuid): TodoList | undefined {
  return database().state.todoLists.find((l) => l.id === id);
}

/** La lista, si quien tiene la sesión es miembro y puede usar listas. */
function memberList(listId: Uuid): { user: DemoUser; list: TodoList } {
  const user = require(PERMISSIONS.listsUse);
  const list = listOf(listId);
  if (!list || !list.memberIds.includes(user.id)) throw new AppError("Esta lista no existe o no eres parte de ella.");
  return { user, list };
}

function memberItem(itemId: Uuid): { user: DemoUser; list: TodoList; item: TodoItem } {
  const item = database().state.todoItems.find((i) => i.id === itemId);
  if (!item) throw new AppError("Esta tarea ya no existe.");
  return { ...memberList(item.listId), item };
}

const canUseLists = (userId: Uuid) => {
  const other = database().state.users.find((u) => u.id === userId);
  return !!other?.isActive && policyOf(other).can(PERMISSIONS.listsUse);
};

/** Avisa a los demás miembros; si ya tienen uno sin leer de la lista, se actualiza. */
function notifyList(actor: DemoUser, list: TodoList, body: string, only?: Uuid) {
  const state = database().state;
  const link = `/listas/${list.id}`;
  const title = `${actor.displayName} · ${list.emoji} ${list.title}`.slice(0, 160);
  for (const userId of list.memberIds) {
    if (userId === actor.id || (only && userId !== only) || !canUseLists(userId)) continue;
    const unread = state.notifications.find((n) => n.userId === userId && n.kind === "list" && n.link === link && !n.readAt);
    if (unread) {
      Object.assign(unread, { title, body: body.slice(0, 140), createdAt: nowIso() });
      database().commit({ table: "notifications", type: "UPDATE", record: unread as never });
    } else {
      notify(userId, "list", title, body, link);
    }
  }
}

function addListMember(actor: DemoUser, list: TodoList, userId: Uuid) {
  if (list.memberIds.includes(userId)) return;
  if (!canUseLists(userId)) throw new AppError("Esa persona no puede usar listas.");
  list.memberIds.push(userId);
  database().commit({ table: "todo_list_members", type: "INSERT", record: { list_id: list.id, user_id: userId } });
  if (userId !== actor.id) {
    notify(userId, "list", `${actor.displayName} te sumó a la lista ${list.emoji} ${list.title}`.slice(0, 160),
      list.description.trim() || "Ábrela para ver qué hay por hacer.", `/listas/${list.id}?nueva=1`);
  }
}

function dropImages(images: TodoImage[]) {
  for (const image of images) {
    for (const path of [image.path, image.thumbPath]) {
      void idbDel(path);
      const url = objectUrls.get(path);
      if (url) URL.revokeObjectURL(url);
      objectUrls.delete(path);
    }
  }
}

const textOf = (value: string, max: number, what: string) => {
  const text = value.trim();
  if (!text) throw new AppError(`Escribe ${what}.`);
  return text.slice(0, max);
};

const demoLists: ListsRepository = {
  async list() {
    const user = require(PERMISSIONS.listsUse);
    const state = database().state;
    return clone(
      state.todoLists
        .filter((l) => l.memberIds.includes(user.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((l) => {
          const items = state.todoItems.filter((i) => i.listId === l.id);
          const { total, done } = progressOf(items);
          return { ...l, total, done, nextDue: nextDueOf(items, l.dueOn) };
        }),
    );
  },
  async get(id) {
    const user = require(PERMISSIONS.listsUse);
    const state = database().state;
    const list = listOf(id);
    if (!list || !list.memberIds.includes(user.id)) return null;
    const items = state.todoItems.filter((i) => i.listId === id);
    const ids = new Set(items.map((i) => i.id));
    return clone({
      list,
      items,
      materials: state.todoMaterials.filter((m) => ids.has(m.itemId)).sort((a, b) => a.position - b.position),
      images: state.todoImages.filter((i) => i.listId === id),
    });
  },
  async create(input) {
    const user = require(PERMISSIONS.listsUse);
    const now = nowIso();
    const list: TodoList = {
      id: uuid(), ownerId: user.id, title: textOf(input.title, 120, "un nombre para la lista"),
      description: input.description.trim().slice(0, 2000), emoji: input.emoji || "📝", dueOn: input.dueOn || null,
      createdAt: now, updatedAt: now, memberIds: [user.id],
    };
    for (const id of input.memberIds) {
      if (id !== user.id && !canUseLists(id)) throw new AppError("Una de las personas elegidas no puede usar listas.");
    }
    database().state.todoLists.push(list);
    database().commit({ table: "todo_lists", type: "INSERT", record: list as never });
    for (const id of input.memberIds) if (id !== user.id) addListMember(user, list, id);
    return list.id;
  },
  async update(id, patch) {
    const { list } = memberList(id);
    if (patch.title !== undefined) list.title = textOf(patch.title, 120, "un nombre para la lista");
    if (patch.description !== undefined) list.description = patch.description.slice(0, 2000);
    if (patch.emoji !== undefined) list.emoji = patch.emoji || "📝";
    if (patch.dueOn !== undefined) list.dueOn = patch.dueOn || null;
    list.updatedAt = nowIso();
    database().commit({ table: "todo_lists", type: "UPDATE", record: list as never });
  },
  async remove(id) {
    const { user, list } = memberList(id);
    if (list.ownerId !== user.id) throw new AppError("Sólo quien creó la lista puede borrarla.");
    const state = database().state;
    const itemIds = new Set(state.todoItems.filter((i) => i.listId === id).map((i) => i.id));
    dropImages(state.todoImages.filter((i) => i.listId === id));
    state.todoImages = state.todoImages.filter((i) => i.listId !== id);
    state.todoMaterials = state.todoMaterials.filter((m) => !itemIds.has(m.itemId));
    state.todoItems = state.todoItems.filter((i) => i.listId !== id);
    state.todoLists = state.todoLists.filter((l) => l.id !== id);
    database().commit({ table: "todo_lists", type: "DELETE", record: null, old: { id } });
  },
  async addMember(listId, userId) {
    const { user, list } = memberList(listId);
    addListMember(user, list, userId);
  },
  async removeMember(listId, userId) {
    const { user, list } = memberList(listId);
    if (userId === list.ownerId || (userId !== user.id && list.ownerId !== user.id)) {
      throw new AppError("No puedes sacar a esta persona de la lista.");
    }
    list.memberIds = list.memberIds.filter((id) => id !== userId);
    database().commit({ table: "todo_list_members", type: "DELETE", record: null, old: { list_id: listId, user_id: userId } });
  },

  async saveItem(input) {
    const state = database().state;
    const existing = input.id ? memberItem(input.id) : null;
    const { user, list } = existing ?? memberList(input.listId);
    const parentId = input.parentId !== undefined ? input.parentId : existing?.item.parentId ?? null;
    if (parentId && (!existing || parentId !== existing.item.parentId)) {
      const parent = state.todoItems.find((i) => i.id === parentId);
      if (!parent || parent.listId !== list.id) throw new AppError("La subtarea debe ser de la misma lista.");
      if (parent.parentId) throw new AppError("Una subtarea no puede tener subtareas.");
    }
    if (input.assigneeId && input.assigneeId !== existing?.item.assigneeId && !list.memberIds.includes(input.assigneeId)) {
      throw new AppError("Sólo se puede asignar a alguien de la lista.");
    }
    const patch: Partial<TodoItem> = { parentId };
    if (input.title !== undefined) patch.title = textOf(input.title, 300, "la tarea");
    if (input.description !== undefined) patch.description = input.description.slice(0, 4000);
    if (input.dueOn !== undefined) patch.dueOn = input.dueOn || null;
    if (input.assigneeId !== undefined) patch.assigneeId = input.assigneeId;
    if (existing) {
      const before = { ...existing.item };
      Object.assign(existing.item, patch);
      database().commit({ table: "todo_items", type: "UPDATE", record: existing.item as never });
      if (patch.assigneeId && patch.assigneeId !== before.assigneeId && patch.assigneeId !== user.id) {
        notifyList(user, list, `👉 Te asignó: ${existing.item.title}`, patch.assigneeId);
      }
      return clone(existing.item);
    }
    const item: TodoItem = {
      id: uuid(), listId: list.id, parentId, title: patch.title ?? textOf("", 1, "la tarea"),
      description: patch.description ?? "", dueOn: patch.dueOn ?? null, assigneeId: patch.assigneeId ?? null,
      startedAt: null, startedBy: null, doneAt: null, doneBy: null, doneDueOn: null, position: Date.now() / 1000, createdBy: user.id, createdAt: nowIso(),
    };
    state.todoItems.push(item);
    database().commit({ table: "todo_items", type: "INSERT", record: item as never });
    if (!parentId) notifyList(user, list, `➕ ${item.title}`);
    if (item.assigneeId && item.assigneeId !== user.id) notifyList(user, list, `👉 Te asignó: ${item.title}`, item.assigneeId);
    return clone(item);
  },
  async setItemStatus(id, status) {
    // Igual que el trigger guard_todo_item de la base.
    const { user, list, item } = memberItem(id);
    if (taskStatusOf(item) === status) return;
    const wasStarted = !!item.startedAt;
    if (status === "pending") {
      Object.assign(item, { startedAt: null, startedBy: null });
    } else if (status === "in_progress" && !item.startedAt) {
      Object.assign(item, { startedAt: nowIso(), startedBy: user.id });
    }
    if (status === "done") {
      Object.assign(item, { doneAt: nowIso(), doneBy: user.id, doneDueOn: item.dueOn });
    } else {
      Object.assign(item, { doneAt: null, doneBy: null, doneDueOn: null });
    }
    database().commit({ table: "todo_items", type: "UPDATE", record: item as never });
    if (item.parentId) return;
    if (status === "done") notifyList(user, list, `✅ ${item.title}`);
    else if (status === "in_progress" && !wasStarted) notifyList(user, list, `⏳ ${item.title}`);
  },
  async deleteItem(id) {
    memberItem(id);
    const state = database().state;
    const ids = new Set([id, ...state.todoItems.filter((i) => i.parentId === id).map((i) => i.id)]);
    dropImages(state.todoImages.filter((i) => ids.has(i.itemId)));
    state.todoImages = state.todoImages.filter((i) => !ids.has(i.itemId));
    state.todoMaterials = state.todoMaterials.filter((m) => !ids.has(m.itemId));
    state.todoItems = state.todoItems.filter((i) => !ids.has(i.id));
    database().commit({ table: "todo_items", type: "DELETE", record: null, old: { id } });
  },

  async saveMaterial(input) {
    const state = database().state;
    const existing = input.id ? state.todoMaterials.find((m) => m.id === input.id) : undefined;
    if (input.id && !existing) throw new AppError("Este material ya no existe.");
    memberItem(existing?.itemId ?? input.itemId);
    const patch: Partial<TodoMaterial> = {};
    if (input.name !== undefined) patch.name = textOf(input.name, 120, "el material");
    if (input.quantity !== undefined) patch.quantity = input.quantity.trim().slice(0, 40);
    if (input.isReady !== undefined) patch.isReady = input.isReady;
    if (existing) {
      Object.assign(existing, patch);
      database().commit({ table: "todo_materials", type: "UPDATE", record: existing as never });
      return clone(existing);
    }
    const material: TodoMaterial = {
      id: uuid(), itemId: input.itemId, name: patch.name ?? textOf("", 1, "el material"),
      quantity: patch.quantity ?? "", isReady: patch.isReady ?? false, position: Date.now() / 1000,
    };
    state.todoMaterials.push(material);
    database().commit({ table: "todo_materials", type: "INSERT", record: material as never });
    return clone(material);
  },
  async deleteMaterial(id) {
    const state = database().state;
    const material = state.todoMaterials.find((m) => m.id === id);
    if (!material) return;
    memberItem(material.itemId);
    state.todoMaterials = state.todoMaterials.filter((m) => m.id !== id);
    database().commit({ table: "todo_materials", type: "DELETE", record: null, old: { id } });
  },

  async addImage(listId, itemId, image) {
    const { user, item } = memberItem(itemId);
    if (item.listId !== listId) throw new AppError("La foto debe estar en la carpeta de su lista.");
    const state = database().state;
    if (state.todoImages.filter((i) => i.itemId === itemId).length >= MAX_TASK_IMAGES) {
      throw new AppError(`Máximo ${MAX_TASK_IMAGES} fotos por tarea.`);
    }
    const id = uuid();
    const path = `lists/${listId}/${id}.${image.extension}`;
    const thumbPath = `lists/${listId}/${id}.thumb.${image.thumbExtension ?? image.extension}`;
    await idbSet(path, image.full);
    await idbSet(thumbPath, image.thumb);
    const saved: TodoImage = {
      id, itemId, listId, path, thumbPath, width: image.width, height: image.height, createdBy: user.id, createdAt: nowIso(),
    };
    // Tras las esperas se releen los datos por si otra pestaña escribió.
    database().state.todoImages.push(saved);
    database().commit({ table: "todo_item_images", type: "INSERT", record: saved as never });
    return clone(saved);
  },
  async deleteImage(image) {
    memberList(image.listId);
    const state = database().state;
    dropImages(state.todoImages.filter((i) => i.id === image.id));
    state.todoImages = state.todoImages.filter((i) => i.id !== image.id);
    database().commit({ table: "todo_item_images", type: "DELETE", record: null, old: { id: image.id } });
  },
  async resolveImages(paths) {
    require(PERMISSIONS.listsUse);
    return localImageUrls(paths);
  },
};

const demoChat = createDemoChat({
  state: () => database().state,
  commit: (change) => database().commit(change),
  me: () => require(PERMISSIONS.chatUse),
  canChat: (userId) => {
    const user = database().state.users.find((u) => u.id === userId);
    return Boolean(user?.isActive) && policyOf(user ?? null).can(PERMISSIONS.chatUse);
  },
  notify,
  imageUrls: localImageUrls,
});

const demoDedications = createDemoDedications({
  state: () => database().state,
  commit: (change) => database().commit(change),
  me: () => require(PERMISSIONS.dedicationsUse),
  canUse: (userId) => {
    const user = database().state.users.find((u) => u.id === userId);
    return Boolean(user?.isActive) && policyOf(user ?? null).can(PERMISSIONS.dedicationsUse);
  },
  people: () => database().state.users.filter((u) => u.isActive).map((u) => u.id),
  notify,
  mediaUrls: localImageUrls,
  forgetMedia: (paths) => dropDemoMedia(paths, objectUrls),
});

const demoMusic = createDemoMusic({
  state: () => database().state,
  commit: (change) => database().commit(change),
  me: () => require(PERMISSIONS.dedicationsUse),
});

export const demoBackend: Backend = {
  mode: "demo",

  auth: {
    getSession: async () => {
      const u = signedInUser();
      return u ? { id: u.id, email: u.email } : null;
    },
    onChange(listener) {
      authListeners.add(listener);
      return () => authListeners.delete(listener);
    },
    async signInWithPassword(email, password) {
      const user = database().state.users.find((u) => u.email === email.trim().toLowerCase());
      if (!user || user.password !== password) throw new Error("Invalid login credentials");
      if (!user.isActive) throw new AppError("Esta cuenta está desactivada.");
      setSession(user);
    },
    async sendMagicLink() {
      throw new AppError("En el modo demo usa la contraseña: demo1234");
    },
    async sendPasswordReset() {
      throw new AppError("En el modo demo no se envían correos: pide el enlace en Administración → Usuarios.");
    },
    async verifyRecovery(tokenHash) {
      const state = database().state;
      const now = nowIso();
      const recovery = state.recoveries.find((r) => r.tokenHash === tokenHash && r.expiresAt > now);
      state.recoveries = state.recoveries.filter((r) => r !== recovery && r.expiresAt > now);
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      const user = state.users.find((u) => u.id === recovery?.userId && u.isActive);
      if (!user) throw new AppError("Este enlace ya no es válido. Pide uno nuevo.");
      setSession(user);
    },
    async updatePassword(password) {
      requireUser().password = password;
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
    async signOut() {
      setSession(null);
    },

    async twoStepStatus() {
      const user = signedInUser();
      if (!user) return { enabled: false, pending: false };
      return { enabled: Boolean(user.twoStepSecret), pending: twoStepPending(user) };
    },
    async startTwoStep() {
      const user = requireUser();
      if (user.twoStepSecret) throw new AppError("La verificación en dos pasos ya está activada.");
      const secret = generateSecret();
      const factorId = crypto.randomUUID();
      pendingTwoStep.set(factorId, { userId: user.id, secret });
      return { factorId, secret, uri: otpauthUri(secret, user.email, DEFAULT_TITLE) };
    },
    async confirmTwoStep(factorId, code) {
      const user = requireUser();
      const pending = pendingTwoStep.get(factorId);
      if (!pending || pending.userId !== user.id) throw new AppError("Este enlace ya no es válido. Pide uno nuevo.");
      if (!(await verifyTotp(pending.secret, code))) throw new AppError("Invalid TOTP code entered");
      pendingTwoStep.delete(factorId);
      user.twoStepSecret = pending.secret;
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      setSession(user, { twoStepDone: true });
    },
    async cancelTwoStep(factorId) {
      pendingTwoStep.delete(factorId);
    },
    async verifyTwoStep(code) {
      const user = signedInUser();
      if (!user) throw new AppError("Necesitas iniciar sesión.");
      await checkTwoStepCode(user, code);
      setSession(user, { twoStepDone: true });
    },
    async disableTwoStep(code) {
      const user = requireUser();
      await checkTwoStepCode(user, code);
      user.twoStepSecret = null;
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      setSession(user);
    },
  },

  content: {
    // Como en Supabase (mappers.ts): un estado guardado por una versión vieja trae efectos sin campos nuevos.
    getSettings: async () => {
      const settings = clone(database().state.settings);
      return delay({ ...settings, effects: normalizeEffects(settings.effects) });
    },
    async updateSettings(patch) {
      const user = requireUser();
      const policy = policyOf(user);
      if ((patch.theme || patch.effects) && !policy.can(PERMISSIONS.themeManage)) throw new AppError("No tienes permiso para cambiar el tema.");
      const { theme: _t, effects: _e, ...rest } = patch;
      if (Object.keys(rest).length && !policy.can(PERMISSIONS.settingsManage)) throw new AppError("No tienes permiso para cambiar la configuración.");
      const state = database().state;
      const old = state.settings;
      state.settings = { ...old, ...patch, updatedAt: nowIso() };
      audit("UPDATE", "site_settings", "1", old, state.settings);
      database().commit({ table: "site_settings", type: "UPDATE", record: state.settings as never });
      return clone(state.settings);
    },

    async listSections() {
      const policy = policyOf(sessionUser());
      const all = [...database().state.sections].sort((a, b) => a.position - b.position);
      if (policy.canAny(PERMISSIONS.contentEdit, PERMISSIONS.sectionsManage)) return delay(clone(all));
      return delay(canViewSite() ? clone(all.filter((s) => s.isVisible)) : []);
    },
    async saveSection(section) {
      const user = require(PERMISSIONS.contentEdit, PERMISSIONS.sectionsManage);
      if (!policyOf(user).can(PERMISSIONS.sectionsManage)) {
        const old = database().state.sections.find((s) => s.id === section.id);
        if (!old || old.kind !== section.kind || old.position !== section.position || old.isVisible !== section.isVisible) {
          throw new AppError("Sólo quien gestiona secciones puede crearlas, moverlas u ocultarlas.");
        }
      }
      return upsertIn<Section>("sections", section);
    },
    async deleteSection(id) {
      require(PERMISSIONS.sectionsManage);
      removeFrom("sections", id);
    },

    listMilestones: async () =>
      delay(canViewSite() ? clone([...database().state.milestones].sort((a, b) => a.happenedOn.localeCompare(b.happenedOn) || a.position - b.position)) : []),
    async saveMilestone(m) {
      require(PERMISSIONS.contentEdit);
      return upsertIn<Milestone>("milestones", m);
    },
    async deleteMilestone(id) {
      require(PERMISSIONS.contentEdit);
      removeFrom("milestones", id);
    },

    async listDates() {
      const manage = policyOf(sessionUser()).can(PERMISSIONS.datesManage);
      const all = database().state.dates;
      return delay(clone(manage ? all : canViewSite() ? all.filter((d) => d.isVisible) : []));
    },
    async saveDate(d) {
      require(PERMISSIONS.datesManage);
      return upsertIn<ImportantDate>("dates", d);
    },
    async deleteDate(id) {
      require(PERMISSIONS.datesManage);
      removeFrom("dates", id);
    },

    async listInterruptions(scope) {
      const all = database().state.interruptions;
      if (scope === "all") {
        // Panel: sólo las que preparó quien está conectado.
        const me = require(PERMISSIONS.interruptionsManage);
        return clone(all.filter((i) => i.createdBy === me.id));
      }
      const user = sessionUser();
      if (!canViewSite() || !user) return [];
      if (scope === "received") {
        const seen = database().state.interruptionViews[user.id] ?? [];
        return clone(all.filter((i) => isSurpriseReceived(i, user.id, seen)));
      }
      return clone(all.filter((i) => isSurpriseLive(i) && isSurpriseFor(i, user.id)));
    },
    async saveInterruption(i) {
      const author = require(PERMISSIONS.interruptionsManage);
      const state = database().state;
      if (i.id) {
        const existing = state.interruptions.find((x) => x.id === i.id);
        if (!existing || existing.createdBy !== author.id) throw new AppError("Sólo puedes cambiar las sorpresas que tú preparaste.");
      }
      const recipient = state.users.find((u) => u.id === i.recipientId && u.isActive);
      if (!recipient || recipient.id === author.id) throw new AppError("Elige para quién es la sorpresa (otra persona).");
      const saved = upsertIn<Interruption>("interruptions", { ...i, createdBy: author.id });
      if (!i.id && isSurpriseLive(saved) && policyOf(recipient).can(PERMISSIONS.siteView)) {
        notify(recipient.id, "system", `${author.displayName} te dejó una sorpresa 🎁`, saved.title, "/mensajes");
      }
      return saved;
    },
    async deleteInterruption(id) {
      const author = require(PERMISSIONS.interruptionsManage);
      const existing = database().state.interruptions.find((x) => x.id === id);
      if (existing && existing.createdBy !== author.id) throw new AppError("Sólo puedes borrar las sorpresas que tú preparaste.");
      removeFrom("interruptions", id);
    },
    async markInterruptionSeen(id) {
      const user = sessionUser();
      if (!user) return;
      const views = (database().state.interruptionViews[user.id] ??= []);
      if (!views.includes(id)) views.push(id);
      database().commit({ table: "interruptions", type: "UPDATE", record: null });
    },
    listSeenInterruptions: async () => {
      const user = sessionUser();
      return user ? [...(database().state.interruptionViews[user.id] ?? [])] : [];
    },

    async reorder(table, orderedIds) {
      const permission = { sections: PERMISSIONS.sectionsManage, photos: PERMISSIONS.photosManage, milestones: PERMISSIONS.contentEdit }[table];
      require(permission);
      const list = database().state[table] as Array<{ id: Uuid; position: number }>;
      orderedIds.forEach((id, index) => {
        const item = list.find((x) => x.id === id);
        if (item) item.position = index;
      });
      audit("UPDATE", table, null, null, { order: orderedIds });
      database().commit({ table, type: "UPDATE", record: null });
    },

    async listBouquetNotes() {
      // Como en Supabase: sin sesión no se lee ninguna (no se adelanta la sorpresa).
      if (!sessionUser()) return delay([]);
      return delay(clone(database().state.bouquetNotes));
    },
    async saveBouquetNote(input) {
      require(PERMISSIONS.themeManage);
      const note = normalizeBouquetNote(input);
      if (!note) throw new AppError("Esa fecha especial no existe.");
      const state = database().state;
      const old = state.bouquetNotes.find((n) => n.dayId === note.dayId) ?? null;
      state.bouquetNotes = [...state.bouquetNotes.filter((n) => n.dayId !== note.dayId), note];
      audit(old ? "UPDATE" : "INSERT", "bouquet_notes", note.dayId, old, note);
      database().commit({ table: "bouquet_notes", type: old ? "UPDATE" : "INSERT", record: note as never });
      return delay(clone(note));
    },
  },

  photos: {
    list: async () =>
      delay(canViewSite() ? clone([...database().state.photos].sort((a, b) => a.takenOn.localeCompare(b.takenOn) || a.position - b.position)) : []),
    async save(photo) {
      require(PERMISSIONS.photosManage);
      return upsertIn<Photo>("photos", { createdAt: nowIso(), ...photo });
    },
    async delete(photo) {
      require(PERMISSIONS.photosManage);
      removeFrom("photos", photo.id);
      for (const path of [photo.storagePath, photo.thumbPath]) {
        if (path) await idbDel(path).catch(() => undefined);
      }
    },
    async upload(full, thumb, extension, thumbExtension = extension) {
      require(PERMISSIONS.photosManage);
      const id = uuid();
      const storagePath = `demo/${id}.${extension}`;
      const thumbPath = `demo/${id}.thumb.${thumbExtension}`;
      await idbSet(storagePath, full);
      await idbSet(thumbPath, thumb);
      return { storagePath, thumbPath };
    },
    async replace(photo, image) {
      require(PERMISSIONS.photosManage);
      const uploaded = await demoBackend.photos.upload(image.full, image.thumb, image.extension, image.thumbExtension);
      const saved = upsertIn<Photo>("photos", {
        ...photo, ...uploaded, externalUrl: null, width: image.width, height: image.height, bytes: image.full.size,
        sourceHash: image.sourceHash ?? null,
      });
      dropDemoMedia([photo.storagePath, photo.thumbPath].filter((p): p is string => !!p), objectUrls);
      return saved;
    },
    async resolveUrls(photos) {
      const result = new Map<Uuid, PhotoUrls>();
      const urlFor = async (path: string) => {
        let url = objectUrls.get(path);
        if (!url) {
          const blob = await idbGet<Blob>(path);
          if (!blob) return null;
          url = URL.createObjectURL(blob);
          objectUrls.set(path, url);
        }
        return url;
      };
      await Promise.all(photos.map(async (p) => {
        if (p.externalUrl) return void result.set(p.id, { full: p.externalUrl, thumb: p.externalUrl });
        if (!p.storagePath) return;
        const full = await urlFor(p.storagePath);
        const thumb = p.thumbPath ? await urlFor(p.thumbPath) : full;
        if (full) result.set(p.id, { full, thumb: thumb ?? full });
      }));
      return result;
    },
    cachedUrls(photos) {
      const result = new Map<Uuid, PhotoUrls>();
      for (const p of photos) {
        if (p.externalUrl) result.set(p.id, { full: p.externalUrl, thumb: p.externalUrl });
        const full = p.storagePath ? objectUrls.get(p.storagePath) : undefined;
        if (full) result.set(p.id, { full, thumb: (p.thumbPath && objectUrls.get(p.thumbPath)) || full });
      }
      return result;
    },
  },

  messaging: {
    async listNotes() {
      const user = requireUser();
      return clone(database().state.notes.filter((n) => n.senderId === user.id || n.recipientId === user.id));
    },
    async sendNote({ recipientId, kind, title, body }) {
      const user = require(PERMISSIONS.notesSend);
      if (recipientId === user.id) throw new AppError("No puedes enviarte una notita a ti mismo.");
      const note: Note = { id: uuid(), senderId: user.id, recipientId, kind, title, body, readAt: null, createdAt: nowIso() };
      database().state.notes.unshift(note);
      database().commit({ table: "notes", type: "INSERT", record: note as never });
      notify(recipientId, "note", `${user.displayName} ${NOTE_TITLES[kind]}`, title || body, "/mensajes");
      return clone(note);
    },
    async markNoteRead(id) {
      const user = requireUser();
      const note = database().state.notes.find((n) => n.id === id && n.recipientId === user.id);
      if (note && !note.readAt) {
        note.readAt = nowIso();
        database().commit({ table: "notes", type: "UPDATE", record: note as never });
      }
    },
    async deleteNote(id) {
      const user = requireUser();
      const state = database().state;
      state.notes = state.notes.filter((n) => !(n.id === id && (n.senderId === user.id || n.recipientId === user.id)));
      database().commit({ table: "notes", type: "DELETE", record: null, old: { id } });
    },

    ...demoChat,

    async listNotifications(limit = 30) {
      const user = requireUser();
      return clone(database().state.notifications.filter((n) => n.userId === user.id).slice(0, limit));
    },
    async markNotificationRead(id) {
      const user = requireUser();
      const n = database().state.notifications.find((x) => x.id === id && x.userId === user.id);
      if (n && !n.readAt) {
        n.readAt = nowIso();
        database().commit({ table: "notifications", type: "UPDATE", record: n as never });
      }
    },
    async sendTestNotification() {
      const user = requireUser();
      const recent = database().state.notifications.some(
        (n) => n.userId === user.id && n.link === "/cuenta" && Date.now() - new Date(n.createdAt).getTime() < 60_000,
      );
      if (recent) throw new AppError("Espera un minuto antes de probar otra vez.");
      notify(user.id, "system", "Así te llegarán los avisos 💖", "Si ves esto en tu celular, ya quedaron activados.", "/cuenta");
    },
    async markAllNotificationsRead(kind) {
      const user = requireUser();
      database().state.notifications
        .filter((n) => n.userId === user.id && !n.readAt && (!kind || n.kind === kind))
        .forEach((n) => (n.readAt = nowIso()));
      database().commit({ table: "notifications", type: "UPDATE", record: null });
    },
  },

  lists: demoLists,
  dedications: demoDedications,
  music: demoMusic,

  users: {
    async getProfile(id) {
      const u = database().state.users.find((x) => x.id === id);
      return u ? toProfile(u) : null;
    },
    async listProfiles() {
      requireUser();
      return database().state.users.map(toProfile);
    },
    async updateProfile(id, patch) {
      const actor = requireUser();
      const state = database().state;
      const user = state.users.find((u) => u.id === id);
      if (!user) throw new AppError("Usuario no encontrado.");
      const changesAccess = (patch.role !== undefined && patch.role !== user.role) || (patch.isActive !== undefined && patch.isActive !== user.isActive);
      if (changesAccess && !policyOf(actor).can(PERMISSIONS.usersManage)) throw new AppError("No tienes permiso para cambiar roles o estados.");
      if (!changesAccess && actor.id !== id && !policyOf(actor).can(PERMISSIONS.usersManage)) throw new AppError("No tienes permiso para hacer esto.");
      const losesSuper = user.role === "super_admin" && user.isActive && (patch.role && patch.role !== "super_admin" || patch.isActive === false);
      if (losesSuper && !state.users.some((u) => u.id !== id && u.role === "super_admin" && u.isActive)) {
        throw new AppError("Debe quedar al menos un super administrador activo.");
      }
      const old = toProfile(user);
      Object.assign(user, patch);
      audit("UPDATE", "profiles", id, old, toProfile(user));
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      return toProfile(user);
    },
    async updateMyColors(colors) {
      const actor = requireUser();
      const user = database().state.users.find((u) => u.id === actor.id);
      if (!user) throw new AppError("Usuario no encontrado.");
      const old = toProfile(user);
      user.themeColors = sanitizeColors(colors);
      audit("UPDATE", "profiles", user.id, old, toProfile(user));
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      return toProfile(user);
    },
    async updateMyProfile(patch) {
      const actor = requireUser();
      const user = database().state.users.find((u) => u.id === actor.id);
      if (!user) throw new AppError("Usuario no encontrado.");
      const old = toProfile(user);
      if (patch.displayName !== undefined) user.displayName = patch.displayName.trim().slice(0, 80);
      if (patch.avatarEmoji !== undefined) user.avatarEmoji = patch.avatarEmoji || null;
      if (patch.bio !== undefined) user.bio = patch.bio.trim().slice(0, 160);
      if (patch.birthday !== undefined) user.birthday = patch.birthday || null;
      audit("UPDATE", "profiles", user.id, old, toProfile(user));
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      return toProfile(user);
    },
    async setMyAvatar(image) {
      const actor = requireUser();
      let path: string | null = null;
      if (image) {
        path = `avatars/${actor.id}/${uuid()}.${image.extension}`;
        await idbSet(path, image.full);
      }
      // Tras subir la foto se releen los datos por si otra pestaña escribió.
      const user = database().state.users.find((u) => u.id === actor.id);
      if (!user) throw new AppError("Usuario no encontrado.");
      const previous = user.avatarPath;
      const old = toProfile(user);
      user.avatarPath = path;
      audit("UPDATE", "profiles", user.id, old, toProfile(user));
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      if (previous) {
        void idbDel(previous);
        const url = objectUrls.get(previous);
        if (url) URL.revokeObjectURL(url);
        objectUrls.delete(previous);
      }
      return toProfile(user);
    },
    async resolveAvatars(paths) {
      requireUser();
      return localImageUrls(paths);
    },
    async myPermissions() {
      const user = sessionUser();
      if (!user) return [];
      const policy = policyOf(user);
      return Object.values(PERMISSIONS).filter((p) => policy.can(p));
    },
    async listPermissions(): Promise<PermissionDefinition[]> {
      return Object.values(PERMISSIONS).map((key) => ({ key, description: PERMISSION_DESCRIPTIONS[key] }));
    },
    async listRolePermissions() {
      return clone(database().state.rolePermissions);
    },
    async setRolePermission(role, permission, granted) {
      require(PERMISSIONS.usersManage);
      const state = database().state;
      state.rolePermissions = state.rolePermissions.filter((rp) => !(rp.role === role && rp.permission === permission));
      if (granted) state.rolePermissions.push({ role, permission });
      audit(granted ? "INSERT" : "DELETE", "role_permissions", role, null, { role, permission });
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
    async createUser({ email, displayName, role, password }) {
      require(PERMISSIONS.usersManage);
      const state = database().state;
      const normalized = email.trim().toLowerCase();
      if (state.users.some((u) => u.email === normalized)) throw new AppError("Ya existe un usuario con ese correo.");
      const user: DemoUser = {
        id: uuid(), email: normalized, password: password || "demo1234", displayName, role,
        isActive: true, avatarUrl: null, createdAt: nowIso(), themeColors: null,
        avatarPath: null, avatarEmoji: null, bio: "", birthday: null,
      };
      state.users.push(user);
      audit("INSERT", "profiles", user.id, null, toProfile(user));
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
    async deleteUser(id) {
      const actor = require(PERMISSIONS.usersManage);
      if (actor.id === id) throw new AppError("No puedes eliminar tu propia cuenta.");
      const state = database().state;
      const user = state.users.find((u) => u.id === id);
      if (user?.role === "super_admin" && !state.users.some((u) => u.id !== id && u.role === "super_admin" && u.isActive)) {
        throw new AppError("Debe quedar al menos un super administrador activo.");
      }
      state.users = state.users.filter((u) => u.id !== id);
      audit("DELETE", "profiles", id, user ? toProfile(user) : null, null);
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
    async createRecoveryLink(id) {
      require(PERMISSIONS.usersManage);
      if (!database().state.users.some((u) => u.id === id)) throw new AppError("Ese usuario no existe.");
      const tokenHash = generateInviteToken();
      database().state.recoveries.push({ tokenHash, userId: id, expiresAt: expiryFromNow(RECOVERY_LINK_HOURS) });
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      return tokenHash;
    },
    async listTwoStepUsers() {
      require(PERMISSIONS.usersManage);
      return database().state.users.filter((u) => u.twoStepSecret).map((u) => u.id);
    },
    async resetTwoStep(id) {
      require(PERMISSIONS.usersManage);
      const user = database().state.users.find((u) => u.id === id);
      if (!user) throw new AppError("Ese usuario no existe.");
      user.twoStepSecret = null;
      audit("UPDATE", "accounts", id, null, { action: "reset_two_step" });
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
    async listAudit({ page, pageSize, order = "desc", ...filters }) {
      require(PERMISSIONS.auditView);
      // state.audit ya está de la más nueva a la más vieja.
      const rows = database().state.audit.filter((a) => matchesAudit(a, filters));
      if (order === "asc") rows.reverse();
      return { entries: clone(rows.slice(page * pageSize, (page + 1) * pageSize)), total: rows.length };
    },
  },

  activity: {
    async track({ sessionId, viewId, device, path, section, deltaSeconds }) {
      const user = sessionUser();
      if (!user) return;
      const delta = Math.min(Math.max(Math.round(deltaSeconds) || 0, 0), 120);
      const state = database().state;
      const now = nowIso();
      let session = state.activitySessions.find((s) => s.id === sessionId);
      if (session) {
        if (session.userId !== user.id) return; // la visita es de otra persona
        session.lastSeenAt = now;
        session.activeSeconds += delta;
        if (device && (device.os || device.browser)) session.device = device;
      } else {
        session = { id: sessionId, userId: user.id, startedAt: now, lastSeenAt: now, device, activeSeconds: delta, pages: 0 };
        state.activitySessions.unshift(session);
      }
      const view = state.activityViews.find((v) => v.id === viewId);
      if (view) {
        if (view.userId !== user.id) return;
        view.seconds = Math.min(view.seconds + delta, 6 * 60 * 60);
      } else {
        state.activityViews.unshift({ id: viewId, sessionId, userId: user.id, path, section, startedAt: now, seconds: delta });
        session.pages += 1;
      }
      database().commit({ table: "activity_sessions", type: session.pages === 0 ? "INSERT" : "UPDATE", record: null });
    },
    async summary(filters) {
      require(PERMISSIONS.auditView);
      const state = database().state;
      const sessions = state.activitySessions.filter((s) => matchesActivity(s, filters));
      const ids = new Set(sessions.map((s) => s.id));
      const views = state.activityViews.filter((v) => ids.has(v.sessionId));
      return summarizeActivity(sessions, views);
    },
    async listSessions({ page, pageSize, order = "desc", ...filters }) {
      require(PERMISSIONS.auditView);
      const rows = database().state.activitySessions
        .filter((s) => matchesActivity(s, filters))
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      if (order === "asc") rows.reverse();
      return { sessions: clone(rows.slice(page * pageSize, (page + 1) * pageSize)), total: rows.length };
    },
    async sessionPages(sessionId) {
      require(PERMISSIONS.auditView);
      const rows = database().state.activityViews
        .filter((v) => v.sessionId === sessionId)
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      return clone(rows);
    },
    async bouquetViews({ limit = 50, dayId, ...filters }) {
      require(PERMISSIONS.auditView);
      const rows = database().state.activityViews
        .filter((v) => v.section === "ramo" && matchesActivity(v, filters) && (!dayId || v.path.startsWith(`/ramo/${dayId}/`)))
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, limit);
      return clone(rows);
    },
  },

  invitations: {
    async list() {
      require(PERMISSIONS.usersManage);
      return clone(database().state.invitations.map(({ tokenHash: _hash, ...rest }) => rest))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async create({ role, note, expiresInHours }) {
      require(PERMISSIONS.usersManage);
      const token = generateInviteToken();
      const invitation: DemoInvitation = {
        id: uuid(), role, note: note.trim().slice(0, 80), createdAt: nowIso(),
        expiresAt: expiryFromNow(expiresInHours), usedAt: null, tokenHash: await hashInviteToken(token),
      };
      database().state.invitations.push(invitation);
      audit("INSERT", "invitations", invitation.id, null, { role, note: invitation.note });
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
      const { tokenHash: _hash, ...visible } = invitation;
      return { invitation: visible, token };
    },
    async revoke(id) {
      require(PERMISSIONS.usersManage);
      const state = database().state;
      state.invitations = state.invitations.filter((i) => i.id !== id);
      audit("DELETE", "invitations", id, null, null);
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
    async check(token) {
      const invitation = await findPendingInvitation(token);
      return invitation ? { valid: true, role: invitation.role } : { valid: false };
    },
    async redeem({ token, email, password, displayName }) {
      const invitation = await findPendingInvitation(token);
      if (!invitation) throw new AppError("Este enlace ya no es válido. Pide uno nuevo.");
      const state = database().state;
      const normalized = email.trim().toLowerCase();
      if (state.users.some((u) => u.email === normalized)) throw new AppError("Ya existe una cuenta con ese correo.");
      if (password.length < MIN_PASSWORD_LENGTH) throw new AppError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      const user: DemoUser = {
        id: uuid(), email: normalized, password, displayName: displayName.trim().slice(0, 80), role: invitation.role,
        isActive: true, avatarUrl: null, createdAt: nowIso(), themeColors: null,
        avatarPath: null, avatarEmoji: null, bio: "", birthday: null,
      };
      state.users.push(user);
      invitation.usedAt = nowIso();
      audit("INSERT", "profiles", user.id, null, toProfile(user));
      database().commit({ table: "site_settings", type: "UPDATE", record: null });
    },
  },

  realtime: {
    subscribe(tables, listener) {
      return database().subscribe((change) => {
        if (tables.includes(change.table)) listener(change);
      });
    },
  },

  push: {
    async register() {
      /* En demo no hay servidor de push: sólo notificaciones locales. */
    },
    async unregister() {
      /* nada que hacer */
    },
  },

  legal: {
    async myConsents() {
      const user = sessionUser();
      if (!user) return [];
      return delay(readDemoConsents().filter((c) => c.userId === user.id).map(({ version, acceptedAt }) => ({ version, acceptedAt })));
    },
    async accept(version) {
      const user = requireUser();
      const all = readDemoConsents();
      all.push({ userId: user.id, version, acceptedAt: nowIso() });
      safeStorage(() => localStorage.setItem(CONSENTS_KEY, JSON.stringify(all)), undefined);
      await delay(undefined);
    },
  },
};

/** En demo las aceptaciones legales viven aparte, como en su propia tabla. */
const CONSENTS_KEY = "demo:legal-consents";
type DemoConsent = { userId: Uuid; version: string; acceptedAt: string };

function readDemoConsents(): DemoConsent[] {
  const raw = safeStorage(() => localStorage.getItem(CONSENTS_KEY), null);
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DemoConsent[]) : [];
  } catch {
    return [];
  }
}

function toProfile(u: DemoUser): Profile {
  return {
    id: u.id, displayName: u.displayName, avatarUrl: u.avatarUrl, role: u.role, isActive: u.isActive, createdAt: u.createdAt,
    avatarPath: u.avatarPath ?? null, avatarEmoji: u.avatarEmoji ?? null, bio: u.bio ?? "", birthday: u.birthday ?? null,
    themeColors: sanitizeColors(u.themeColors),
  };
}
