import { describe, expect, it } from "vitest";
import { backgroundTrack, isDirectAudio } from "./PlayerContext";

const labels = { title: "Canción de fondo", artist: "", from: "Nuestra canción de fondo" };

describe("canción de fondo en el reproductor", () => {
  it("un enlace de YouTube suena con su reproductor, no con <audio>", () => {
    expect(isDirectAudio("https://youtu.be/7UO0O6ADu4Q")).toBe(false);
    expect(backgroundTrack("https://youtu.be/7UO0O6ADu4Q?si=x", labels)).toMatchObject({
      source: "youtube", url: "https://www.youtube.com/watch?v=7UO0O6ADu4Q", from: { kind: "background" },
    });
  });

  it("Spotify también va a su reproductor", () => {
    expect(backgroundTrack("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", labels).source).toBe("spotify");
  });

  it("un archivo de audio suena directo", () => {
    expect(isDirectAudio("https://example.supabase.co/storage/v1/object/public/x/cancion.mp3")).toBe(true);
    expect(backgroundTrack("https://example.supabase.co/x/cancion.mp3", labels)).toMatchObject({ source: "preview", url: "https://example.supabase.co/x/cancion.mp3" });
  });
});
