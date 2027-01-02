import { describe, expect, it } from "vitest";
import {
  DEMO_CATALOG, formatDuration, fullSongQuery, hasTrack, isSearchable, moveSong, normalizeQuery, playlistName, safeArtwork,
  sanitizeTrack, searchCatalog, sortPlaylists, trackFromLink, type MusicPlaylistWithSongs,
} from "./music";

describe("normalizeQuery / isSearchable", () => {
  it("quita espacios de más y pone tope", () => {
    expect(normalizeQuery("  lloro   por\tti ")).toBe("lloro por ti");
    expect(normalizeQuery("a".repeat(300))).toHaveLength(100);
  });
  it("pide al menos 2 letras", () => {
    expect(isSearchable(" a ")).toBe(false);
    expect(isSearchable("ab")).toBe(true);
  });
});

describe("sanitizeTrack", () => {
  it("deja el enlace de YouTube canónico y le pone carátula", () => {
    expect(sanitizeTrack({ title: " Perfect ", artist: "Ed Sheeran", source: "youtube", url: "https://youtu.be/2Vv-BfVoq4g?si=abc" })).toEqual({
      title: "Perfect", artist: "Ed Sheeran", source: "youtube", url: "https://www.youtube.com/watch?v=2Vv-BfVoq4g",
      artworkUrl: "https://i.ytimg.com/vi/2Vv-BfVoq4g/mqdefault.jpg", durationSec: null,
    });
  });

  it("acepta vistas previas de iTunes y sus carátulas", () => {
    const track = sanitizeTrack({
      title: "Lloro por ti", artist: "Enrique Bunbury", source: "preview",
      url: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/a.m4a",
      artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/x/300x300bb.jpg", durationSec: 245.4,
    });
    expect(track).toMatchObject({ source: "preview", durationSec: 245, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/x/300x300bb.jpg" });
  });

  it("rechaza vistas previas de otro servidor, enlaces http y títulos vacíos", () => {
    expect(sanitizeTrack({ title: "x", source: "preview", url: "https://evil.example/a.m4a" })).toBeNull();
    expect(sanitizeTrack({ title: "x", source: "youtube", url: "http://youtube.com/watch?v=2Vv-BfVoq4g" })).toBeNull();
    expect(sanitizeTrack({ title: "  ", source: "youtube", url: "https://youtu.be/2Vv-BfVoq4g" })).toBeNull();
    expect(sanitizeTrack(null)).toBeNull();
  });

  it("descarta carátulas de servidores no permitidos (la CSP no las dejaría cargar)", () => {
    expect(safeArtwork("https://evil.example/x.jpg")).toBeNull();
    expect(safeArtwork("javascript:alert(1)")).toBeNull();
    const track = sanitizeTrack({ title: "x", source: "spotify", url: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", artworkUrl: "https://evil.example/x.jpg" });
    expect(track?.artworkUrl).toBeNull();
  });
});

describe("trackFromLink", () => {
  it("convierte un enlace pegado en canción", () => {
    expect(trackFromLink("https://open.spotify.com/intl-es/track/4uLU6hMCjMI75M1A2tKUQC?si=1", "Nuestra canción")).toMatchObject({
      title: "Nuestra canción", source: "spotify", url: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
    });
    expect(trackFromLink("https://youtu.be/2Vv-BfVoq4g")?.title).toBe("YouTube");
    expect(trackFromLink("hola")).toBeNull();
  });
});

describe("utilidades", () => {
  it("formatDuration", () => {
    expect(formatDuration(187)).toBe("3:07");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("");
  });

  it("hasTrack compara por enlace", () => {
    expect(hasTrack([{ url: "https://a.co/1" }], { url: "https://a.co/1" })).toBe(true);
    expect(hasTrack([], { url: "https://a.co/1" })).toBe(false);
  });

  it("playlistName usa lo escrito o numera el nombre por defecto", () => {
    expect(playlistName("  Para el carro ", [], "Mi playlist")).toBe("Para el carro");
    expect(playlistName("", [], "Mi playlist")).toBe("Mi playlist");
    expect(playlistName("", ["Mi playlist", "Mi playlist 2"], "Mi playlist")).toBe("Mi playlist 3");
  });

  it("moveSong sube y baja sin salirse", () => {
    expect(moveSong(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveSong(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("sortPlaylists: la cambiada más recientemente primero y sus canciones en orden", () => {
    const song = (id: string, position: number) => ({ id, playlistId: "p", position, createdAt: "", title: id, artist: "", source: "link" as const, url: `https://a.co/${id}`, artworkUrl: null, durationSec: null });
    const item = (id: string, updatedAt: string, songs = [song("b", 2), song("a", 1)]): MusicPlaylistWithSongs =>
      ({ playlist: { id, ownerId: "u", name: id, emoji: "🎧", createdAt: "", updatedAt }, songs });
    const sorted = sortPlaylists([item("vieja", "2026-01-01"), item("nueva", "2026-12-01")]);
    expect(sorted.map((p) => p.playlist.id)).toEqual(["nueva", "vieja"]);
    expect(sorted[0]!.songs.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("searchCatalog busca sin tildes ni mayúsculas en título y artista", () => {
    expect(searchCatalog(DEMO_CATALOG, "ED sheeran").length).toBe(2);
    expect(searchCatalog(DEMO_CATALOG, "color ojos")[0]?.title).toBe("El color de tus ojos");
    expect(searchCatalog(DEMO_CATALOG, "")).toEqual([]);
  });

  it("el catálogo demo es válido", () => {
    for (const track of DEMO_CATALOG) expect(sanitizeTrack(track)).toEqual(track);
  });
});

describe("fullSongQuery", () => {
  it("busca la versión completa por artista y nombre", () => {
    expect(fullSongQuery({ title: "  Lloro por ti ", artist: "Enrique  Bunbury" })).toBe("Enrique Bunbury Lloro por ti");
  });
});
