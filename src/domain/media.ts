/**
 * Fotos y videos: qué es cada archivo y cada ruta guardada. Funciones puras
 * (probadas sin navegador).
 *
 * Un video se guarda como `<id>.mp4` (o `.webm` si el navegador no sabía
 * codificar MP4) y su portada como `<id>.thumb.webp`: así se sabe que es un
 * video sólo por la ruta, sin columnas nuevas en cada tabla.
 */

/** Extensiones de los videos ya guardados (las que todos los navegadores reproducen). */
export const VIDEO_EXTENSIONS = ["mp4", "webm"] as const;

/** Lo que se acepta al elegir archivos donde se pueden subir fotos y videos. */
export const MEDIA_ACCEPT = "image/*,.heic,.heif,video/*,.mov,.m4v,.mkv,.3gp";

const VIDEO_FILE_RE = /\.(mp4|m4v|mov|webm|mkv|3gp|3g2|avi|mpe?g)$/i;
const VIDEO_PATH_RE = /\.(mp4|webm)$/i;

/** ¿El archivo elegido es un video? (por su tipo o, si el teléfono no lo dice, por su nombre). */
export function isVideoFile(file: { type: string; name?: string }): boolean {
  if (file.type) return file.type.startsWith("video/");
  return VIDEO_FILE_RE.test(file.name ?? "");
}

/** ¿Esta ruta guardada (o URL firmada) es un video? */
export function isVideoPath(path: string | null | undefined): boolean {
  if (!path) return false;
  return VIDEO_PATH_RE.test(path.split(/[?#]/)[0]!);
}

/** «1:05» a partir de segundos. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
