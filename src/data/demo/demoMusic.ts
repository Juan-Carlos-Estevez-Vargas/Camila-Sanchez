/**
 * Reproductor de música del modo demo, con las mismas reglas que la migración
 * music_playlists: cada quien ve y cambia sólo sus playlists, hasta 50
 * playlists y 200 canciones cada una. Sin backend no hay buscador real: se
 * busca en un catálogo pequeño de muestra (domain/music.ts → DEMO_CATALOG).
 */
import { AppError } from "@/core/errors";
import {
  DEMO_CATALOG, MAX_PLAYLIST_NAME, MAX_PLAYLIST_SONGS, MAX_PLAYLISTS, sanitizeTrack, searchCatalog, sortPlaylists,
  type MusicPlaylist, type MusicPlaylistSong,
} from "@/domain/music";
import type { Uuid } from "@/domain/types";
import type { MusicRepository, RealtimeChange } from "@/data/ports";

export interface DemoMusicState {
  musicPlaylists: MusicPlaylist[];
  musicPlaylistSongs: MusicPlaylistSong[];
}

export interface DemoMusicDeps {
  state(): DemoMusicState;
  commit(change: Omit<RealtimeChange, "old"> & { old?: RealtimeChange["old"] }): void;
  /** Quien tiene la sesión, si puede usar música (si no, lanza). */
  me(): { id: Uuid };
}

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const clone = <T>(value: T): T => structuredClone(value);

function cleanName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > MAX_PLAYLIST_NAME) throw new AppError("Ponle un nombre a la playlist (hasta 80 letras).");
  return clean;
}

export function createDemoMusic(deps: DemoMusicDeps): MusicRepository {
  const mine = (id: Uuid) => {
    const me = deps.me();
    const playlist = deps.state().musicPlaylists.find((p) => p.id === id);
    if (!playlist || playlist.ownerId !== me.id) throw new AppError("Esa playlist no existe.");
    return playlist;
  };
  const touch = (playlist: MusicPlaylist) => {
    playlist.updatedAt = nowIso();
  };

  return {
    async search(query) {
      deps.me();
      return { provider: "demo", tracks: clone(searchCatalog(DEMO_CATALOG, query)) };
    },

    async listPlaylists() {
      const me = deps.me();
      const state = deps.state();
      return clone(sortPlaylists(state.musicPlaylists
        .filter((p) => p.ownerId === me.id)
        .map((playlist) => ({ playlist, songs: state.musicPlaylistSongs.filter((s) => s.playlistId === playlist.id) }))));
    },

    async createPlaylist(input) {
      const me = deps.me();
      const state = deps.state();
      if (state.musicPlaylists.filter((p) => p.ownerId === me.id).length >= MAX_PLAYLISTS) {
        throw new AppError(`Máximo ${MAX_PLAYLISTS} playlists.`);
      }
      const now = nowIso();
      const playlist: MusicPlaylist = { id: uuid(), ownerId: me.id, name: cleanName(input.name), emoji: input.emoji || "🎧", createdAt: now, updatedAt: now };
      state.musicPlaylists.push(playlist);
      deps.commit({ table: "music_playlists", type: "INSERT", record: { ...playlist } });
      return clone(playlist);
    },

    async updatePlaylist(id, patch) {
      const playlist = mine(id);
      if (patch.name !== undefined) playlist.name = cleanName(patch.name);
      if (patch.emoji !== undefined) playlist.emoji = patch.emoji || "🎧";
      touch(playlist);
      deps.commit({ table: "music_playlists", type: "UPDATE", record: { ...playlist } });
      return clone(playlist);
    },

    async deletePlaylist(id) {
      mine(id);
      const state = deps.state();
      state.musicPlaylists = state.musicPlaylists.filter((p) => p.id !== id);
      state.musicPlaylistSongs = state.musicPlaylistSongs.filter((s) => s.playlistId !== id);
      deps.commit({ table: "music_playlists", type: "DELETE", record: null, old: { id } });
    },

    async addSong(playlistId, track) {
      const playlist = mine(playlistId);
      const clean = sanitizeTrack(track);
      if (!clean) throw new AppError("Esa canción no se puede guardar.");
      const state = deps.state();
      if (state.musicPlaylistSongs.filter((s) => s.playlistId === playlistId).length >= MAX_PLAYLIST_SONGS) {
        throw new AppError(`Máximo ${MAX_PLAYLIST_SONGS} canciones por playlist.`);
      }
      const song: MusicPlaylistSong = { ...clean, id: uuid(), playlistId, position: Date.now() / 1000, createdAt: nowIso() };
      state.musicPlaylistSongs.push(song);
      touch(playlist);
      deps.commit({ table: "music_playlist_songs", type: "INSERT", record: { ...song } });
      return clone(song);
    },

    async removeSong(id) {
      const state = deps.state();
      const song = state.musicPlaylistSongs.find((s) => s.id === id);
      if (!song) return;
      mine(song.playlistId);
      state.musicPlaylistSongs = state.musicPlaylistSongs.filter((s) => s.id !== id);
      deps.commit({ table: "music_playlist_songs", type: "DELETE", record: null, old: { id } });
    },

    async reorderSongs(playlistId, orderedIds) {
      mine(playlistId);
      deps.state().musicPlaylistSongs.forEach((song) => {
        const index = orderedIds.indexOf(song.id);
        if (song.playlistId === playlistId && index >= 0) song.position = index + 1;
      });
      deps.commit({ table: "music_playlist_songs", type: "UPDATE", record: null });
    },
  };
}
