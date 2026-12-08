/**
 * Optimiza un video en el navegador antes de subirlo, con WebCodecs (la
 * librería mediabunny, que se carga sólo cuando hace falta):
 *
 *   - Lo baja a 720p y a máx. 30 fps, con el bitrate justo para que pese poco
 *     y se vea bien (ver videoSizing.ts), en MP4 (H.264 + AAC) o, si el
 *     navegador no sabe esos códecs, en lo que sí sepa codificar.
 *   - Lo re-codifica sin los metadatos del original (la ubicación GPS, el
 *     modelo del teléfono…), como se hace con las fotos.
 *   - Saca una portada (un cuadro cerca del primer segundo) que se optimiza
 *     como cualquier foto: es la miniatura de las cuadrículas.
 *
 * Si el navegador no puede re-codificar (sin WebCodecs) y el video ya es
 * MP4/WebM liviano, se sube tal cual; si no, se explica qué hacer.
 */
import { AppError } from "@/core/errors";
import { msg } from "@/i18n/store";
import type { OptimizedImage } from "@/services/images/optimize";
import {
  VIDEO_MAX_BYTES, VIDEO_MAX_FPS, VIDEO_MAX_INPUT_BYTES, maxVideoSeconds, planVideo,
} from "./videoSizing";

/** Lo que hace falta para convertir la portada en miniatura (el ImageProcessor). */
export interface PosterOptimizer {
  process(file: Blob): Promise<OptimizedImage>;
}

export type VideoProgress = (fraction: number) => void;

const PLAYABLE: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm" };

async function canvasToBlob(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("poster"))), "image/jpeg", 0.92));
}

/** Portada con el reproductor del navegador (cuando no hay WebCodecs). */
function posterFromElement(file: Blob): Promise<{ blob: Blob; width: number; height: number; duration: number }> {
  return new Promise((resolve, reject) => {
    // Se copia a un Blob propio: la URL es siempre blob: (nunca texto del archivo).
    const url = URL.createObjectURL(new Blob([file], { type: file.type || "video/mp4" }));
    if (!url.startsWith("blob:")) { reject(new AppError(msg().ui.upload.cantOpenVideo)); return; }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const done = (fn: () => void) => { fn(); URL.revokeObjectURL(url); video.removeAttribute("src"); video.load(); };
    video.onerror = () => done(() => reject(new AppError(msg().ui.upload.cantOpenVideo)));
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, (video.duration || 0) / 3); };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d")?.drawImage(video, 0, 0);
      const { videoWidth: width, videoHeight: height, duration } = video;
      void canvasToBlob(canvas)
        .then((blob) => done(() => resolve({ blob, width, height, duration })))
        .catch(() => done(() => reject(new AppError(msg().ui.upload.cantOpenVideo))));
    };
    video.src = url;
  });
}

const tooLong = () => new AppError(msg().ui.upload.videoTooLong(Math.floor(maxVideoSeconds() / 60)));

/** Sube el original si ya se puede reproducir en cualquier lado y no pesa mucho. */
async function keepOriginal(file: File, posters: PosterOptimizer): Promise<OptimizedImage> {
  const extension = PLAYABLE[file.type];
  if (!extension) throw new AppError(msg().ui.upload.cantOptimizeVideo);
  if (file.size > VIDEO_MAX_BYTES) throw tooLong();
  const frame = await posterFromElement(file);
  const poster = await posters.process(frame.blob);
  return {
    full: file, thumb: poster.thumb, width: frame.width, height: frame.height,
    mime: file.type, extension, thumbExtension: poster.extension, kind: "video",
    durationSec: frame.duration, originalBytes: file.size, sourceWidth: frame.width, sourceHeight: frame.height,
  };
}

export async function optimizeVideo(file: File, posters: PosterOptimizer, onProgress?: VideoProgress): Promise<OptimizedImage> {
  if (file.size > VIDEO_MAX_INPUT_BYTES) throw new AppError(msg().ui.upload.videoTooBig);
  if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") return keepOriginal(file, posters);

  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) throw new AppError(msg().ui.upload.cantOpenVideo);
    const [durationSec, sourceWidth, sourceHeight] = await Promise.all([
      input.computeDuration(), track.getDisplayWidth(), track.getDisplayHeight(),
    ]);
    const plan = planVideo({ width: sourceWidth, height: sourceHeight, durationSec });
    if (!plan) throw tooLong();

    const [videoCodec, audioCodec] = await Promise.all([
      mb.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: plan.width, height: plan.height, bitrate: plan.videoBitrate }),
      mb.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: 48000, bitrate: plan.audioBitrate }),
    ]);
    if (!videoCodec) return keepOriginal(file, posters);
    // MP4 para H.264/HEVC/AV1 (se reproduce en todos lados); WebM si sólo hay VP9.
    const webm = videoCodec === "vp9" && audioCodec !== "aac";
    const output = new mb.Output({
      format: webm ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: "in-memory" }),
      target: new mb.BufferTarget(),
    });

    // Portada: un cuadro cerca del primer segundo, optimizado como foto.
    const sink = new mb.CanvasSink(track, { width: plan.width, height: plan.height, fit: "contain" });
    const frame = await sink.getCanvas(Math.min(1, durationSec / 3)).catch(() => null);
    const posterBlob = frame ? await canvasToBlob(frame.canvas) : (await posterFromElement(file)).blob;
    const poster = await posters.process(posterBlob);

    const conversion = await mb.Conversion.init({
      input,
      output,
      video: {
        width: plan.width, height: plan.height, fit: "contain", codec: videoCodec,
        bitrate: plan.videoBitrate, frameRate: VIDEO_MAX_FPS, forceTranscode: true,
        allowTransformationMetadata: false,
      },
      audio: audioCodec ? { codec: audioCodec, bitrate: plan.audioBitrate } : { discard: true },
      // Sin metadatos del original (ubicación, teléfono…).
      tags: {},
      showWarnings: false,
    });
    if (!conversion.isValid) return keepOriginal(file, posters);
    conversion.onProgress = (p) => onProgress?.(p);
    await conversion.execute();
    const buffer = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buffer) throw new AppError(msg().ui.upload.cantOptimizeVideo);
    const mime = webm ? "video/webm" : "video/mp4";
    let full: Blob = new Blob([buffer], { type: mime });
    let extension = webm ? "webm" : "mp4";
    // Si el original ya era más liviano y reproducible, mejor el original.
    if (PLAYABLE[file.type] && file.size < full.size && file.size <= VIDEO_MAX_BYTES && sourceWidth <= plan.width + 2) {
      full = file;
      extension = PLAYABLE[file.type]!;
    }
    if (full.size > VIDEO_MAX_BYTES) throw tooLong();
    return {
      full, thumb: poster.thumb, width: plan.width, height: plan.height, mime: full.type, extension,
      thumbExtension: poster.extension, kind: "video", durationSec,
      originalBytes: file.size, sourceWidth, sourceHeight,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(msg().ui.upload.cantOptimizeVideo);
  } finally {
    input.dispose?.();
  }
}
