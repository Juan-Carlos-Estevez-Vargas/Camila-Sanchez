import { useEffect, useRef, useState } from "react";
import { PERMISSIONS } from "@/domain/permissions";
import { useT } from "@/i18n";
import { claimAudio, onAudioClaimed } from "@/services/audio/audioFocus";
import { useAuth } from "@/state/AuthContext";
import { openMusicHub } from "@/features/music/musicHubStore";
import { usePlayer } from "@/features/player/PlayerContext";

/**
 * El ícono ♪ de la portada. Con cuenta (y permiso de dedicatorias) abre el
 * reproductor de música: nuestra playlist, el buscador y las playlists
 * propias. Sin cuenta sólo pone o pausa la canción de fondo, si hay una.
 * En una fecha especial con música, su botón ocupa el lugar y éste se corre
 * a su lado (`beside`).
 */
export function MusicButton({ url, beside }: { url: string | null; beside: boolean }) {
  const { user, policy } = useAuth();
  if (user && policy.can(PERMISSIONS.dedicationsUse)) return <MusicHubButton beside={beside} />;
  return url && !beside ? <MusicToggle url={url} /> : null;
}

function MusicHubButton({ beside }: { beside: boolean }) {
  const t = useT().music;
  const { current } = usePlayer();
  return (
    <button type="button" className={`music-toggle btn btn--icon${beside ? " music-toggle--beside" : ""}${current ? " is-playing" : ""}`}
      data-tour="music" aria-haspopup="dialog" aria-label={t.open} title={t.open} onClick={() => openMusicHub(current?.from.kind === "playlist" ? "playlists" : "ours", current?.from.kind === "playlist" ? current.from.id : null)}>
      <span aria-hidden>{current ? "♫" : "♪"}</span>
    </button>
  );
}

/** Música de fondo opcional: nunca suena sola, sólo si la persona la activa. */
export function MusicToggle({ url }: { url: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const t = useT().site;

  useEffect(() => () => audio.current?.pause(), []);
  // Si empieza a sonar la playlist, la música de fondo se pausa.
  useEffect(() => onAudioClaimed("background", () => {
    audio.current?.pause();
    setPlaying(false);
  }), []);

  const toggle = async () => {
    audio.current ??= Object.assign(new Audio(url), { loop: true, volume: 0.5 });
    if (playing) {
      audio.current.pause();
      setPlaying(false);
    } else {
      try {
        await audio.current.play();
        claimAudio("background");
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  return (
    <button className="music-toggle btn btn--icon" data-tour="music" onClick={toggle} aria-pressed={playing} aria-label={t.music} title={playing ? t.pauseMusic : t.playMusic}>
      <span aria-hidden>{playing ? "❚❚" : "♪"}</span>
    </button>
  );
}
