/**
 * El reproductor de música que abre el ícono ♪ de la portada. Tres pestañas:
 *   - Nuestra playlist: todas las canciones de las dedicatorias (y la canción
 *     de fondo de la portada, si hay);
 *   - Buscar: canciones de YouTube (o vistas previas de iTunes) y enlaces
 *     pegados, para escucharlas o sumarlas a una playlist;
 *   - Mis playlists: las playlists propias (crear, renombrar, ordenar, borrar).
 *
 * Lo que suena lo toca el reproductor flotante de siempre (MiniPlayer): al
 * empezar una canción este panel se cierra para dejarlo a la vista.
 */
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { buildPlaylist, parseSongLink } from "@/domain/songs";
import { youtubeSearchUrl } from "@/domain/specialMusic";
import {
  formatDuration, fullSongQuery, hasTrack, isSearchable, moveSong, normalizeQuery, playlistName, trackFromLink,
  type MusicPlaylistWithSongs, type MusicSearchResult, type MusicTrack,
} from "@/domain/music";
import { useT } from "@/i18n";
import { useAuth } from "@/state/AuthContext";
import { useBackend } from "@/state/BackendContext";
import { useLocalizedContent } from "@/state/SiteContentStore";
import { useToast } from "@/state/ToastContext";
import { EmptyState, Spinner } from "@/ui/Feedback";
import { Modal } from "@/ui/Modal";
import { useAsync } from "@/ui/useAsync";
import { useConfirm } from "@/ui/useConfirm";
import { onRovingKeyDown, rovingTabIndex } from "@/ui/rovingFocus";
import { backgroundTrack, musicToPlayerTracks, toPlayerTracks, usePlayer, type PlayerTrack } from "@/features/player/PlayerContext";
import type { MusicHubTab } from "./musicHubStore";
import "./music.scss";

/** Cambios que mueven «nuestra playlist». */
const DEDICATION_TABLES = ["dedications", "dedication_songs"] as const;
const TABS: MusicHubTab[] = ["ours", "search", "playlists"];
const PLAYLIST_EMOJIS = ["🎧", "💖", "🌙", "☀️", "🌹", "🎸", "💃", "😴", "🚗", "🌧️"];
const SOURCE_BADGE: Record<MusicTrack["source"], string> = { youtube: "YouTube", spotify: "Spotify", preview: "", link: "🔗" };

/**
 * Lo último que buscó cada quien (sigue ahí al volver a abrir el panel). Va con
 * el id de la cuenta: si en el mismo celular o navegador entra otra persona,
 * no ve lo que buscó la anterior.
 */
let lastSearch: { userId: string | null; query: string; result: MusicSearchResult | null } = { userId: null, query: "", result: null };

function lastSearchOf(userId: string | null) {
  return lastSearch.userId === userId ? lastSearch : { userId, query: "", result: null };
}

interface Props {
  tab: MusicHubTab;
  playlistId: string | null;
  onClose(): void;
}

// --- piezas -------------------------------------------------------------------

function Art({ track, fallback }: { track: Pick<MusicTrack, "artworkUrl">; fallback: string }) {
  return track.artworkUrl
    ? <img className="music-row__art" src={track.artworkUrl} alt="" loading="lazy" />
    : <span className="music-row__art music-row__art--emoji" aria-hidden>{fallback}</span>;
}

function TrackInfo({ track }: { track: MusicTrack }) {
  const t = useT().music;
  const duration = track.source === "preview" ? t.search.preview : formatDuration(track.durationSec);
  return (
    <span className="music-row__main">
      <strong className="music-row__title">{track.title}</strong>
      <span className="music-row__meta muted">
        {[track.artist, SOURCE_BADGE[track.source], duration].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}

function PlayButton({ title, playing, onPlay }: { title: string; playing: boolean; onPlay(): void }) {
  const t = useT().music;
  return (
    <button type="button" className="btn btn--icon btn--soft" aria-label={t.playSong(title)} onClick={onPlay}>
      <span aria-hidden>{playing ? "🔊" : "▶"}</span>
    </button>
  );
}

/**
 * Botón ＋ y, debajo de la canción (dentro de la misma fila, a todo lo ancho),
 * el menú de «Agregar a…» mis playlists o a una nueva.
 */
function AddToPlaylist({ track, playlists, onAdded }: { track: MusicTrack; playlists: MusicPlaylistWithSongs[]; onAdded(): void }) {
  const backend = useBackend();
  const toast = useToast();
  const t = useT().music;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuId = useId();

  const addTo = async (item: MusicPlaylistWithSongs | null) => {
    setBusy(true);
    try {
      let target = item;
      if (!target) {
        const playlist = await backend.music.createPlaylist({
          name: playlistName("", playlists.map((p) => p.playlist.name), t.playlists.defaultName), emoji: "🎧",
        });
        target = { playlist, songs: [] };
      }
      if (hasTrack(target.songs, track)) {
        toast.show({ title: t.add.already(target.playlist.name) });
      } else {
        await backend.music.addSong(target.playlist.id, track);
        toast.success(t.add.added(target.playlist.name));
      }
      setOpen(false);
      onAdded();
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={`btn btn--icon btn--ghost music-add__toggle${open ? " is-open" : ""}`} aria-label={t.add.label(track.title)}
        aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((v) => !v)}>
        <span aria-hidden>{t.add.button}</span>
      </button>
      {open && (
        <div id={menuId} className="music-add" role="group" aria-label={t.add.menuTitle}>
          <span className="music-add__title muted">{t.add.menuTitle}</span>
          {playlists.map((item) => {
            const inside = hasTrack(item.songs, track);
            return (
              <button key={item.playlist.id} type="button" className={`music-add__item${inside ? " is-in" : ""}`} disabled={busy} onClick={() => void addTo(item)}>
                {item.playlist.emoji} {item.playlist.name}{inside && <span aria-hidden> ✓</span>}
              </button>
            );
          })}
          <button type="button" className="music-add__item music-add__item--new" disabled={busy} onClick={() => void addTo(null)}>
            {t.add.newPlaylist}
          </button>
        </div>
      )}
    </>
  );
}

// --- Nuestra playlist ---------------------------------------------------------

function OursPanel({ play, playingKey }: { play(tracks: PlayerTrack[], start: number, shuffle?: boolean): void; playingKey: string | null }) {
  const backend = useBackend();
  const t = useT().music;
  const { content } = useLocalizedContent();
  const { data, error, loading, reload } = useAsync(() => backend.dedications.list(), [backend]);
  const queue = useMemo(() => toPlayerTracks(buildPlaylist(data ?? [], "oldest")), [data]);
  const background = content?.settings.musicUrl ?? null;

  useEffect(() => backend.realtime.subscribe([...DEDICATION_TABLES], () => void reload()), [backend, reload]);

  const backgroundSong: PlayerTrack | null = background
    ? backgroundTrack(background, { title: t.ours.backgroundTitle, artist: content?.settings.siteTitle ?? "", from: t.ours.background })
    : null;

  return (
    <div className="music-panel stack">
      <p className="muted music-panel__intro">{t.ours.intro}</p>
      {backgroundSong && (
        <div className="music-row music-row--feature">
          <span className="music-row__art music-row__art--emoji" aria-hidden>💞</span>
          <span className="music-row__main">
            <strong className="music-row__title">{t.ours.background}</strong>
            <span className="music-row__meta muted">{t.ours.backgroundHint}</span>
          </span>
          <PlayButton title={t.ours.background} playing={playingKey === backgroundSong.key} onPlay={() => play([backgroundSong], 0, false)} />
        </div>
      )}
      {loading && !data ? <Spinner /> : error && !data ? <p className="muted">{t.ours.loadError}</p> : queue.length === 0 ? (
        <EmptyState icon="🎧" title={t.ours.empty}><p className="muted">{t.ours.emptyHint}</p></EmptyState>
      ) : (
        <>
          <div className="row music-panel__actions">
            <span className="muted">{t.ours.summary(queue.length)}</span>
            <button type="button" className="btn" onClick={() => play(queue, 0, false)}>{t.playAll}</button>
            <button type="button" className="btn btn--soft" onClick={() => play(queue, Math.floor(Math.random() * queue.length), true)}>{t.shuffle}</button>
          </div>
          <ol className="music-list">
            {queue.map((track, index) => (
              <li key={track.key} className={`music-row${playingKey === track.key ? " is-playing" : ""}`} aria-current={playingKey === track.key || undefined}>
                {track.artworkUrl ? <img className="music-row__art" src={track.artworkUrl} alt="" loading="lazy" />
                  : <span className="music-row__art music-row__art--emoji" aria-hidden>{track.from.emoji}</span>}
                <span className="music-row__main">
                  <strong className="music-row__title">{track.title}</strong>
                  <span className="music-row__meta muted">{[track.artist, `${track.from.emoji} ${track.from.title}`].filter(Boolean).join(" · ")}</span>
                </span>
                <PlayButton title={track.title} playing={playingKey === track.key} onPlay={() => play(queue, index, false)} />
              </li>
            ))}
          </ol>
        </>
      )}
      <Link className="music-panel__link" to="/dedicatorias/playlist">{t.ours.manage}</Link>
    </div>
  );
}

// --- Buscar -------------------------------------------------------------------

function SearchPanel({ playlists, onPlaylistsChanged, play, playingKey }: {
  playlists: MusicPlaylistWithSongs[];
  onPlaylistsChanged(): void;
  play(tracks: PlayerTrack[], start: number, shuffle?: boolean): void;
  playingKey: string | null;
}) {
  const backend = useBackend();
  const t = useT().music;
  const userId = useAuth().user?.id ?? null;
  const [query, setQuery] = useState(() => lastSearchOf(userId).query);
  const [result, setResult] = useState<MusicSearchResult | null>(() => lastSearchOf(userId).result);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [linkTitle, setLinkTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const pasted = parseSongLink(query.trim()) ? query.trim() : null;
  const linkTrack = pasted ? trackFromLink(pasted, linkTitle) : null;

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    lastSearch = { userId, query, result };
  }, [userId, query, result]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pasted) return;
    if (!isSearchable(query)) {
      setProblem(t.search.tooShort);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      setResult(await backend.music.search(normalizeQuery(query)));
    } catch (error) {
      setResult(null);
      setProblem(error instanceof Error && error.message ? error.message : t.search.failed);
    } finally {
      setBusy(false);
    }
  };

  const from = { kind: "search" as const, id: null, title: t.search.from, emoji: "🔎" };
  const tracks = result?.tracks ?? [];
  const queue = musicToPlayerTracks(tracks, from);

  return (
    <div className="music-panel stack">
      <form className="music-search" role="search" onSubmit={(e) => void submit(e)}>
        <label className="visually-hidden" htmlFor="music-search">{t.search.label}</label>
        <input ref={input} id="music-search" className="input" type="search" value={query} maxLength={500} autoComplete="off"
          placeholder={t.search.placeholder} onChange={(e) => {
            setQuery(e.target.value);
            setProblem(null);
          }} />
        <button type="submit" className="btn" disabled={busy || !!pasted}>{busy ? t.search.searching : t.search.button}</button>
      </form>
      {problem && <p className="field__error" role="alert">{problem}</p>}

      {linkTrack ? (
        <div className="stack music-link">
          <label className="field">
            <span className="field__label">{t.search.linkTitle}</span>
            <input className="input" value={linkTitle} maxLength={200} onChange={(e) => setLinkTitle(e.target.value)} />
          </label>
          <ul className="music-list">
            <li className="music-row">
              <Art track={linkTrack} fallback="🔗" />
              <TrackInfo track={{ ...linkTrack, artist: linkTrack.artist || t.search.fromLink }} />
              <PlayButton title={linkTrack.title} playing={false} onPlay={() => play(musicToPlayerTracks([linkTrack], from), 0, false)} />
              <AddToPlaylist track={linkTrack} playlists={playlists} onAdded={onPlaylistsChanged} />
            </li>
          </ul>
        </div>
      ) : !result ? (
        <p className="muted">{t.search.hint}</p>
      ) : (
        <>
          <p className="muted music-panel__note">
            {result.provider === "youtube" ? t.search.full : result.provider === "demo" ? t.search.demo
              : `${t.search.previews} ${t.search.why[result.fallback ?? "no_key"]}`}
            {" "}<a href={youtubeSearchUrl(normalizeQuery(query))} target="_blank" rel="noopener noreferrer">{t.search.onYouTube}</a>
          </p>
          {tracks.length === 0 ? <p className="muted">{t.search.empty}</p> : (
            <ul className="music-list" aria-live="polite">
              {tracks.map((track, index) => {
                const key = queue[index]!.key;
                return (
                  <li key={key} className={`music-row${playingKey === key ? " is-playing" : ""}`}>
                    <Art track={track} fallback="🎵" />
                    <TrackInfo track={track} />
                    <PlayButton title={track.title} playing={playingKey === key} onPlay={() => play(queue, index, false)} />
                    <AddToPlaylist track={track} playlists={playlists} onAdded={onPlaylistsChanged} />
                    {track.source === "preview" && (
                      <a className="music-row__full" href={youtubeSearchUrl(fullSongQuery(track))} target="_blank" rel="noopener noreferrer"
                        aria-label={t.search.fullSongLabel(track.title)}>
                        {t.search.fullSong}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// --- Mis playlists ------------------------------------------------------------

function PlaylistDetail({ item, onBack, onChanged, play, playingKey, goSearch }: {
  item: MusicPlaylistWithSongs;
  onBack(): void;
  onChanged(): void;
  play(tracks: PlayerTrack[], start: number, shuffle?: boolean): void;
  playingKey: string | null;
  goSearch(): void;
}) {
  const backend = useBackend();
  const toast = useToast();
  const t = useT().music;
  const [confirm, confirmDialog] = useConfirm();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(item.playlist.name);
  const { playlist, songs } = item;
  const queue = musicToPlayerTracks(songs, { kind: "playlist", id: playlist.id, title: playlist.name, emoji: playlist.emoji });

  const run = async (task: () => Promise<unknown>, success?: string) => {
    try {
      await task();
      if (success) toast.success(success);
    } catch (error) {
      toast.error(error);
    }
    onChanged();
  };

  const remove = async () => {
    const ok = await confirm({ title: t.playlists.confirmDelete, body: t.playlists.confirmDeleteBody, confirmLabel: t.playlists.delete, danger: true });
    if (!ok) return;
    await run(() => backend.music.deletePlaylist(playlist.id), t.playlists.deleted);
    onBack();
  };

  const ids = songs.map((s) => s.id);

  return (
    <div className="music-panel stack">
      <button type="button" className="btn btn--sm btn--ghost music-panel__back" onClick={onBack}>{t.playlists.back}</button>
      <div className="music-detail__head">
        <span className="music-detail__emoji" aria-hidden>{playlist.emoji}</span>
        {renaming ? (
          <form className="music-detail__rename" onSubmit={(e) => {
            e.preventDefault();
            void run(() => backend.music.updatePlaylist(playlist.id, { name: playlistName(name, [], playlist.name) })).then(() => setRenaming(false));
          }}>
            <label className="visually-hidden" htmlFor="music-rename">{t.playlists.rename}</label>
            <input id="music-rename" className="input" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn btn--sm">{t.playlists.save}</button>
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => setRenaming(false)}>{t.playlists.cancel}</button>
          </form>
        ) : (
          <div className="music-detail__title">
            <h3>{playlist.name}</h3>
            <span className="muted">{t.playlists.count(songs.length)}</span>
          </div>
        )}
      </div>
      <div className="row music-panel__actions">
        <button type="button" className="btn" disabled={!songs.length} onClick={() => play(queue, 0, false)}>{t.playAll}</button>
        <button type="button" className="btn btn--soft" disabled={!songs.length} onClick={() => play(queue, Math.floor(Math.random() * queue.length), true)}>{t.shuffle}</button>
        {!renaming && <button type="button" className="btn btn--ghost" onClick={() => setRenaming(true)}>{t.playlists.rename}</button>}
        <button type="button" className="btn btn--ghost music-detail__delete" onClick={() => void remove()}>{t.playlists.delete}</button>
      </div>
      <div className="music-detail__emojis" role="radiogroup" aria-label={t.playlists.emoji} onKeyDown={onRovingKeyDown}>
        {PLAYLIST_EMOJIS.map((emoji) => (
          <button key={emoji} type="button" role="radio" className="music-detail__emoji-option" aria-checked={playlist.emoji === emoji}
            tabIndex={rovingTabIndex(playlist.emoji === emoji)} onClick={() => void run(() => backend.music.updatePlaylist(playlist.id, { emoji }))}>
            {emoji}
          </button>
        ))}
      </div>
      {songs.length === 0 ? (
        <EmptyState icon="🎶" title={t.playlists.noSongs}>
          <button type="button" className="btn btn--soft" onClick={goSearch}>{t.playlists.goSearch}</button>
        </EmptyState>
      ) : (
        <ol className="music-list">
          {songs.map((song, index) => {
            const key = queue[index]!.key;
            return (
              <li key={song.id} className={`music-row${playingKey === key ? " is-playing" : ""}`} aria-current={playingKey === key || undefined}>
                <Art track={song} fallback={playlist.emoji} />
                <TrackInfo track={song} />
                <PlayButton title={song.title} playing={playingKey === key} onPlay={() => play(queue, index, false)} />
                <span className="music-row__tools">
                  <button type="button" className="btn btn--icon btn--ghost" disabled={index === 0} aria-label={t.playlists.moveUp(song.title)}
                    onClick={() => void run(() => backend.music.reorderSongs(playlist.id, moveSong(ids, song.id, -1)))}><span aria-hidden>↑</span></button>
                  <button type="button" className="btn btn--icon btn--ghost" disabled={index === songs.length - 1} aria-label={t.playlists.moveDown(song.title)}
                    onClick={() => void run(() => backend.music.reorderSongs(playlist.id, moveSong(ids, song.id, 1)))}><span aria-hidden>↓</span></button>
                  <button type="button" className="btn btn--icon btn--ghost" aria-label={t.playlists.remove(song.title)}
                    onClick={() => void run(() => backend.music.removeSong(song.id), t.playlists.removed)}><span aria-hidden>✕</span></button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {confirmDialog}
    </div>
  );
}

function PlaylistsPanel({ playlists, loading, failed, selected, onSelect, onChanged, play, playingKey, goSearch }: {
  playlists: MusicPlaylistWithSongs[];
  loading: boolean;
  failed: boolean;
  selected: string | null;
  onSelect(id: string | null): void;
  onChanged(): void;
  play(tracks: PlayerTrack[], start: number, shuffle?: boolean): void;
  playingKey: string | null;
  goSearch(): void;
}) {
  const backend = useBackend();
  const toast = useToast();
  const t = useT().music;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const current = playlists.find((p) => p.playlist.id === selected);

  if (current) {
    return <PlaylistDetail item={current} onBack={() => onSelect(null)} onChanged={onChanged} play={play} playingKey={playingKey} goSearch={goSearch} />;
  }

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const playlist = await backend.music.createPlaylist({
        name: playlistName(name, playlists.map((p) => p.playlist.name), t.playlists.defaultName), emoji: "🎧",
      });
      toast.success(t.playlists.created);
      setName("");
      onChanged();
      onSelect(playlist.id);
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="music-panel stack">
      <p className="muted music-panel__intro">{t.playlists.intro}</p>
      <form className="music-search" onSubmit={(e) => void create(e)}>
        <label className="visually-hidden" htmlFor="music-new">{t.playlists.namePlaceholder}</label>
        <input id="music-new" className="input" value={name} maxLength={80} placeholder={t.playlists.namePlaceholder} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn" disabled={busy}>{t.playlists.newButton}</button>
      </form>
      {loading && !playlists.length ? <Spinner /> : failed && !playlists.length ? <p className="muted">{t.playlists.loadError}</p> : playlists.length === 0 ? (
        <EmptyState icon="🎧" title={t.playlists.empty}><p className="muted">{t.playlists.emptyHint}</p></EmptyState>
      ) : (
        <ul className="music-playlists">
          {playlists.map(({ playlist, songs }) => {
            const cover = songs.find((s) => s.artworkUrl)?.artworkUrl ?? null;
            return (
              <li key={playlist.id}>
                <button type="button" className="music-playlist card card--interactive" aria-label={t.playlists.open(playlist.name)} onClick={() => onSelect(playlist.id)}>
                  {cover ? <img className="music-playlist__cover" src={cover} alt="" loading="lazy" />
                    : <span className="music-playlist__cover music-playlist__cover--emoji" aria-hidden>{playlist.emoji}</span>}
                  <span className="music-playlist__name">{cover && <span aria-hidden>{playlist.emoji} </span>}{playlist.name}</span>
                  <span className="muted music-playlist__count">{t.playlists.count(songs.length)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// --- el panel -----------------------------------------------------------------

export default function MusicHub({ tab: initialTab, playlistId, onClose }: Props) {
  const backend = useBackend();
  const player = usePlayer();
  const t = useT().music;
  const [tab, setTab] = useState<MusicHubTab>(initialTab);
  const [selected, setSelected] = useState<string | null>(playlistId);
  const { data, loading, error, reload } = useAsync(() => backend.music.listPlaylists(), [backend]);
  const playlists = data ?? [];

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = backend.realtime.subscribe(["music_playlists", "music_playlist_songs"], () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 200);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [backend, reload]);

  const play = (tracks: PlayerTrack[], start: number, shuffle = false) => {
    player.play(tracks, start, { shuffle });
    onClose();
  };
  const playingKey = player.current?.key ?? null;

  return (
    <Modal title={t.title} onClose={onClose} wide>
      <div className="music-hub" data-music-hub>
        <div className="tabs music-hub__tabs" role="tablist" aria-label={t.tabs.label} onKeyDown={onRovingKeyDown}>
          {TABS.map((id) => (
            <button key={id} id={`music-tab-${id}`} type="button" role="tab" className="tab" aria-selected={tab === id} aria-controls={`music-panel-${id}`}
              tabIndex={rovingTabIndex(tab === id)} onClick={() => setTab(id)}>
              {t.tabs[id]}
            </button>
          ))}
        </div>
        <div id={`music-panel-${tab}`} role="tabpanel" aria-labelledby={`music-tab-${tab}`}>
          {tab === "ours" && <OursPanel play={play} playingKey={playingKey} />}
          {tab === "search" && <SearchPanel playlists={playlists} onPlaylistsChanged={() => void reload()} play={play} playingKey={playingKey} />}
          {tab === "playlists" && (
            <PlaylistsPanel playlists={playlists} loading={loading} failed={!!error} selected={selected} onSelect={setSelected}
              onChanged={() => void reload()} play={play} playingKey={playingKey} goSearch={() => setTab("search")} />
          )}
        </div>
      </div>
    </Modal>
  );
}
