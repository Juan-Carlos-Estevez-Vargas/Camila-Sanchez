import { describe, expect, it } from "vitest";
import { formatDuration, isVideoFile, isVideoPath } from "./media";

describe("fotos y videos", () => {
  it("reconoce un video elegido por su tipo o, sin tipo, por su nombre", () => {
    expect(isVideoFile({ type: "video/quicktime", name: "IMG_1.MOV" })).toBe(true);
    expect(isVideoFile({ type: "image/heic", name: "IMG_2.HEIC" })).toBe(false);
    expect(isVideoFile({ type: "", name: "clip.mov" })).toBe(true);
    expect(isVideoFile({ type: "", name: "foto.jpg" })).toBe(false);
  });

  it("reconoce un video guardado por su ruta, también en URLs firmadas", () => {
    expect(isVideoPath("u/a.mp4")).toBe(true);
    expect(isVideoPath("https://x.supabase.co/storage/v1/object/sign/photos/u/a.webm?token=abc")).toBe(true);
    expect(isVideoPath("u/a.thumb.webp")).toBe(false);
    expect(isVideoPath("u/a.mov")).toBe(false);
    expect(isVideoPath(null)).toBe(false);
  });

  it("escribe la duración como m:ss", () => {
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(0)).toBe("0:00");
  });
});
