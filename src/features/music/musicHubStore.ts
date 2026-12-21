/**
 * Pedido de abrir el reproductor de música (desde el ícono ♪ de la portada o
 * desde el reproductor flotante), con la pestaña y la playlist que se quieren ver.
 */
import { useSyncExternalStore } from "react";
import type { Uuid } from "@/domain/types";

export type MusicHubTab = "ours" | "search" | "playlists";

export interface MusicHubRequest {
  tab: MusicHubTab;
  playlistId: Uuid | null;
}

let request: MusicHubRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const get = () => request;

export function openMusicHub(tab: MusicHubTab = "ours", playlistId: Uuid | null = null): void {
  request = { tab, playlistId };
  emit();
}

export function closeMusicHub(): void {
  request = null;
  emit();
}

/** null mientras está cerrado. */
export function useMusicHubRequest(): MusicHubRequest | null {
  return useSyncExternalStore(subscribe, get, () => null);
}
