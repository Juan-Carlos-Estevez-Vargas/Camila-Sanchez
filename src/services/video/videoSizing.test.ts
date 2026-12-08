import { describe, expect, it } from "vitest";
import { formatDuration, isVideoFile, isVideoPath } from "@/domain/media";
import { VIDEO_MAX_BYTES, VIDEO_MIN_BITRATE, maxVideoSeconds, planVideo } from "./videoSizing";

describe("videos", () => {
  it("reconoce un video por su tipo o, sin tipo, por su nombre", () => {
    expect(isVideoFile({ type: "video/quicktime", name: "IMG_1.MOV" })).toBe(true);
    expect(isVideoFile({ type: "", name: "clip.MOV" })).toBe(true);
    expect(isVideoFile({ type: "image/heic", name: "foto.heic" })).toBe(false);
    expect(isVideoFile({ type: "", name: "foto.jpg" })).toBe(false);
  });

  it("una ruta guardada es video si termina en .mp4 o .webm (aunque sea una URL firmada)", () => {
    expect(isVideoPath("abc/def.mp4")).toBe(true);
    expect(isVideoPath("https://x.supabase.co/storage/v1/object/sign/photos/a/b.webm?token=1")).toBe(true);
    expect(isVideoPath("abc/def.thumb.webp")).toBe(false);
    expect(isVideoPath(null)).toBe(false);
  });

  it("baja a 720p sin deformar y con medidas pares", () => {
    const plan = planVideo({ width: 1920, height: 1080, durationSec: 30 })!;
    expect([plan.width, plan.height]).toEqual([1280, 720]);
    const vertical = planVideo({ width: 1080, height: 1920, durationSec: 30 })!;
    expect([vertical.width, vertical.height]).toEqual([720, 1280]);
    const odd = planVideo({ width: 853, height: 479, durationSec: 5 })!;
    expect(odd.width % 2 + odd.height % 2).toBe(0);
  });

  it("un video corto va con buena calidad y uno largo baja el bitrate para caber", () => {
    const short = planVideo({ width: 1920, height: 1080, durationSec: 20 })!;
    expect(short.videoBitrate).toBe(2_500_000);
    const long = planVideo({ width: 1920, height: 1080, durationSec: 4 * 60 })!;
    expect(long.videoBitrate).toBeLessThan(2_500_000);
    expect(long.videoBitrate).toBeGreaterThanOrEqual(VIDEO_MIN_BITRATE);
    expect(long.expectedBytes).toBeLessThanOrEqual(VIDEO_MAX_BYTES);
  });

  it("uno demasiado largo no cabe: se pide uno más corto", () => {
    expect(planVideo({ width: 1280, height: 720, durationSec: maxVideoSeconds() + 30 })).toBeNull();
    expect(maxVideoSeconds()).toBeGreaterThan(5 * 60);
  });

  it("muestra la duración como en el celular", () => {
    expect(formatDuration(5)).toBe("0:05");
    expect(formatDuration(65.4)).toBe("1:05");
  });
});
