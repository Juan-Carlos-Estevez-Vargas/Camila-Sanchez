/**
 * Cálculos puros para optimizar un video (probados sin navegador): a qué
 * tamaño y con cuántos bits por segundo se re-codifica para que se vea bien
 * en el celular y quepa en el almacenamiento.
 */

/** Lado mayor máximo: 720p (1280 px) se ve nítido en un teléfono y pesa poco. */
export const VIDEO_MAX_EDGE = 1280;
/** Peso máximo del video ya optimizado (los buckets aceptan hasta 50 MB). */
export const VIDEO_MAX_BYTES = 45 * 1024 * 1024;
/** Peso máximo del archivo que se elige (antes de optimizar). */
export const VIDEO_MAX_INPUT_BYTES = 2 * 1024 * 1024 * 1024;
/** Bitrate de video de buena calidad a 720p. */
export const VIDEO_TARGET_BITRATE = 2_500_000;
/** Por debajo de esto el video se ve mal: mejor pedir uno más corto. */
export const VIDEO_MIN_BITRATE = 700_000;
export const AUDIO_BITRATE = 96_000;
/** Cuadros por segundo máximos (60 fps del celular pesan el doble sin verse mejor aquí). */
export const VIDEO_MAX_FPS = 30;

export interface VideoPlan {
  width: number;
  height: number;
  videoBitrate: number;
  audioBitrate: number;
  /** Peso esperado (bytes). */
  expectedBytes: number;
}

/** Duración máxima (segundos) que cabe con la calidad mínima. */
export const maxVideoSeconds = (maxBytes = VIDEO_MAX_BYTES): number =>
  Math.floor((maxBytes * 8 * 0.95) / (VIDEO_MIN_BITRATE + AUDIO_BITRATE));

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * Tamaño y bitrate del video optimizado. null si es tan largo que ni con la
 * calidad mínima cabe (hay que pedir uno más corto).
 */
export function planVideo(
  source: { width: number; height: number; durationSec: number },
  maxEdge = VIDEO_MAX_EDGE,
  maxBytes = VIDEO_MAX_BYTES,
): VideoPlan | null {
  const longest = Math.max(source.width, source.height, 1);
  const scale = Math.min(1, maxEdge / longest);
  const width = even(source.width * scale);
  const height = even(source.height * scale);
  const duration = Math.max(source.durationSec, 0.1);
  // Margen del 5 % para el contenedor y los cuadros clave.
  const budget = Math.floor((maxBytes * 8 * 0.95) / duration) - AUDIO_BITRATE;
  // Un video más chico que 720p no necesita tanto bitrate.
  const pixels = (width * height) / (1280 * 720);
  const wanted = Math.round(VIDEO_TARGET_BITRATE * Math.min(1, Math.max(0.35, pixels)));
  const videoBitrate = Math.min(wanted, budget);
  if (videoBitrate < VIDEO_MIN_BITRATE && budget < wanted) return null;
  return {
    width,
    height,
    videoBitrate,
    audioBitrate: AUDIO_BITRATE,
    expectedBytes: Math.ceil(((videoBitrate + AUDIO_BITRATE) * duration) / 8),
  };
}
