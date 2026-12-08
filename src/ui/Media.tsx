/**
 * Fotos y videos en la misma interfaz.
 *
 *   - `MediaView`: en grande. Un video se ve con el reproductor del navegador
 *     (con su portada mientras carga), una foto como <img>.
 *   - `PlayBadge`: el ▶ que se pone sobre la miniatura de un video en las
 *     cuadrículas (el contenedor queda relativo solo, ver _media.scss).
 */
import type { CSSProperties } from "react";
import { useT } from "@/i18n";

interface MediaViewProps {
  src: string;
  /** ¿Es un video? (ver isVideoPath). */
  video: boolean;
  /** Portada del video (su miniatura). */
  poster?: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  autoPlay?: boolean;
}

export function MediaView({ src, video, poster, alt = "", className, style, width, height, autoPlay }: MediaViewProps) {
  if (!video) return <img src={src} alt={alt} className={className} style={style} width={width} height={height} decoding="async" />;
  return (
    <video src={src} poster={poster} className={className} style={style} width={width} height={height}
      controls playsInline preload="metadata" autoPlay={autoPlay} aria-label={alt || undefined}>
      <track kind="captions" />
    </video>
  );
}

/** ▶ sobre la miniatura de un video. */
export function PlayBadge() {
  const t = useT().ui.media;
  return <span className="media-play" role="img" aria-label={t.video}><span aria-hidden>▶</span></span>;
}
