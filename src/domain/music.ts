/**
 * El reproductor de música (el ícono ♪ de la portada): canciones que se
 * buscan o se pegan y las playlists propias de cada persona.
 *
 * Nada de esto depende de la interfaz. Las canciones pueden ser:
 *   - youtube / spotify: se incrusta su reproductor (canción completa);
 *   - preview: la vista previa de 30 segundos de iTunes (lo que da el buscador
 *     cuando no hay clave de YouTube);
 *   - link: cualquier otro enlace https, que se abre aparte.
 */
import { parseSongLink, MAX_SONG_URL } from "./songs";
import type { Uuid } from "./types";

export const MUSIC_SOURCES = ["youtube", "spotify", "preview", "link"] as const;
export type MusicSource = (typeof MUSIC_SOURCES)[number];

/** Una canción para sonar o guardar (sin id: así llega del buscador). */
export interface MusicTrack {
  title: string;
  artist: string;
  source: MusicSource;
  url: string;
  /** Carátula (YouTube o Apple); null si no hay. */
  artworkUrl: string | null;
  durationSec: number | null;
}

export interface MusicPlaylist {
  id: Uuid;
  ownerId: Uuid;
  name: string;
  emoji: string;
  createdAt: string;
  updatedAt: string;
}

export interface MusicPlaylistSong extends MusicTrack {
  id: Uuid;
  playlistId: Uuid;
  position: number;
  createdAt: string;
}

export interface MusicPlaylistWithSongs {
  playlist: MusicPlaylist;
  songs: MusicPlaylistSong[];
}

/** De dónde salieron los resultados: YouTube da canciones completas; iTunes, 30 s. */
export type MusicProvider = "youtube" | "itunes" | "demo";

/**
 * Por qué salieron vistas previas de iTunes y no YouTube: falta la clave
 * YOUTUBE_API_KEY, se acabó la cuota del día o YouTube falló.
 */
export type MusicFallback = "no_key" | "quota" | "error";

export interface MusicSearchResult {
  provider: MusicProvider;
  tracks: MusicTrack[];
  fallback?: MusicFallback;
}

/** Búsqueda en YouTube de la versión completa de una vista previa. */
export function fullSongQuery(track: Pick<MusicTrack, "title" | "artist">): string {
  return normalizeQuery(`${track.artist} ${track.title}`);
}

/** Igual que en la base de datos (migración music_playlists). */
export const MAX_PLAYLISTS = 50;
export const MAX_PLAYLIST_SONGS = 200;
export const MAX_PLAYLIST_NAME = 80;
export const MAX_QUERY = 100;
export const MIN_QUERY = 2;

const PREVIEW_URL = /^https:\/\/audio-ssl\.itunes\.apple\.com\/\S+$/;
const ARTWORK_URL = /^https:\/\/(i\.ytimg\.com|is[0-9]+-ssl\.mzstatic\.com)\/\S+$/;

/** Lo que se manda a buscar: sin espacios de más y con tope. */
export function normalizeQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
}

export function isSearchable(raw: string): boolean {
  return normalizeQuery(raw).length >= MIN_QUERY;
}

/** Sólo carátulas https de YouTube o Apple (lo mismo que deja la CSP). */
export function safeArtwork(url: unknown): string | null {
  return typeof url === "string" && url.length <= MAX_SONG_URL && ARTWORK_URL.test(url) ? url : null;
}

/** Carátula de un video de YouTube a partir de su enlace. */
export function youtubeArtwork(url: string): string | null {
  const link = parseSongLink(url);
  return link?.source === "youtube" && link.kind === "video" ? `https://i.ytimg.com/vi/${link.id}/mqdefault.jpg` : null;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max) : "");

/**
 * Revisa una canción que llega de afuera (el buscador o un dato guardado):
 * enlace https válido para su tipo, título presente y carátula permitida.
 * null si no sirve.
 */
export function sanitizeTrack(raw: unknown): MusicTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = text(r.title, 200);
  const artist = text(r.artist, 200);
  const rawUrl = typeof r.url === "string" ? r.url.trim() : "";
  if (!title || !rawUrl || rawUrl.length > MAX_SONG_URL) return null;
  let source: MusicSource;
  let url: string;
  if (r.source === "preview") {
    if (!PREVIEW_URL.test(rawUrl)) return null;
    source = "preview";
    url = rawUrl;
  } else {
    const link = parseSongLink(rawUrl);
    if (!link) return null;
    source = link.source;
    url = link.url;
  }
  const duration = typeof r.durationSec === "number" && Number.isFinite(r.durationSec) && r.durationSec >= 0 && r.durationSec <= 86400
    ? Math.round(r.durationSec) : null;
  return { title, artist, source, url, artworkUrl: safeArtwork(r.artworkUrl) ?? (source === "youtube" ? youtubeArtwork(url) : null), durationSec: duration };
}

/**
 * Una canción a partir de un enlace pegado (YouTube, Spotify u otro).
 * El título se puede escribir; si no, queda uno genérico.
 */
export function trackFromLink(raw: string, title = "", artist = ""): MusicTrack | null {
  const link = parseSongLink(raw);
  if (!link) return null;
  const fallback = link.source === "youtube" ? "YouTube" : link.source === "spotify" ? "Spotify" : new URL(link.url).hostname;
  return sanitizeTrack({ title: title.trim() || fallback, artist, source: link.source, url: link.url });
}

/** «3:07» a partir de segundos. */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** ¿Ya está esta canción en la playlist? (mismo enlace). */
export function hasTrack(songs: readonly Pick<MusicTrack, "url">[], track: Pick<MusicTrack, "url">): boolean {
  return songs.some((s) => s.url === track.url);
}

/** Nombre de una playlist nueva: lo escrito o «Mi playlist 2», «3»… */
export function playlistName(raw: string, existing: readonly string[], base: string): string {
  const clean = raw.replace(/\s+/g, " ").trim().slice(0, MAX_PLAYLIST_NAME);
  if (clean) return clean;
  if (!existing.includes(base)) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!existing.includes(name)) return name;
  }
}

export const byPlaylistPosition = (a: MusicPlaylistSong, b: MusicPlaylistSong) =>
  a.position - b.position || a.createdAt.localeCompare(b.createdAt);

/** Las playlists, la cambiada más recientemente primero. */
export function sortPlaylists(items: readonly MusicPlaylistWithSongs[]): MusicPlaylistWithSongs[] {
  return [...items]
    .map((item) => ({ ...item, songs: [...item.songs].sort(byPlaylistPosition) }))
    .sort((a, b) => b.playlist.updatedAt.localeCompare(a.playlist.updatedAt));
}

/** Mueve una canción una posición arriba (-1) o abajo (+1): los ids en el orden nuevo. */
export function moveSong(ids: readonly Uuid[], id: Uuid, delta: -1 | 1): Uuid[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/**
 * Canciones de muestra para el modo demo (sin backend no hay buscador real):
 * filtra por título o artista.
 */
export const DEMO_CATALOG: readonly MusicTrack[] = [
  { title: "El color de tus ojos", artist: "Banda MS", source: "youtube", url: "https://www.youtube.com/watch?v=7UO0O6ADu4Q", artworkUrl: "https://i.ytimg.com/vi/7UO0O6ADu4Q/mqdefault.jpg", durationSec: null },
  { title: "Perfect", artist: "Ed Sheeran", source: "youtube", url: "https://www.youtube.com/watch?v=2Vv-BfVoq4g", artworkUrl: "https://i.ytimg.com/vi/2Vv-BfVoq4g/mqdefault.jpg", durationSec: null },
  { title: "Thinking Out Loud", artist: "Ed Sheeran", source: "youtube", url: "https://www.youtube.com/watch?v=lp-EO5I60KA", artworkUrl: "https://i.ytimg.com/vi/lp-EO5I60KA/mqdefault.jpg", durationSec: null },
  { title: "All of Me", artist: "John Legend", source: "youtube", url: "https://www.youtube.com/watch?v=450p7goxZqg", artworkUrl: "https://i.ytimg.com/vi/450p7goxZqg/mqdefault.jpg", durationSec: null },
];

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function searchCatalog(catalog: readonly MusicTrack[], query: string): MusicTrack[] {
  const words = fold(normalizeQuery(query)).split(" ").filter(Boolean);
  if (!words.length) return [];
  return catalog.filter((t) => {
    const hay = fold(`${t.title} ${t.artist}`);
    return words.every((w) => hay.includes(w));
  });
}
