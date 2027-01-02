/**
 * Edge Function: buscador de canciones del reproductor de música.
 *
 * Recibe { query } de alguien con sesión y permiso dedications.use y devuelve
 * canciones listas para sonar en la app:
 *
 *   - Con el secreto YOUTUBE_API_KEY (YouTube Data API v3, gratis: 10.000
 *     unidades al día y cada búsqueda gasta 100, o sea ~100 búsquedas
 *     diarias), busca videos de música en YouTube: canciones completas.
 *   - Sin ese secreto, o si YouTube falla o se acabó la cuota del día, busca
 *     en la API pública de iTunes (sin clave): trae la carátula y una vista
 *     previa de 30 segundos de cada canción. La respuesta dice por qué
 *     (`fallback`: no_key, quota o error) para que la app lo explique.
 *
 * Para que la cuota rinda, los resultados de YouTube se guardan 7 días en
 * public.music_search_cache, por el SHA-256 de la búsqueda en minúsculas (el
 * texto no se guarda ni se sabe quién buscó): repetir una búsqueda no gasta
 * cuota. Esa tabla sólo la lee esta función; nadie puede listar lo que otros
 * buscaron.
 *
 * La búsqueda se hace aquí (y no en el navegador) para que la clave nunca
 * llegue al navegador y para no abrir la CSP a más servidores.
 */
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { corsHeaders, json } from "../_shared/cors.ts";
import { allow, TOO_MANY } from "../_shared/rateLimit.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const YOUTUBE_API_KEY = Deno.env.get("YOUTUBE_API_KEY") ?? "";
/** País de la tienda de iTunes (precios y catálogo); Colombia por defecto. */
const ITUNES_COUNTRY = (Deno.env.get("MUSIC_COUNTRY") ?? "CO").slice(0, 2).toUpperCase();

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const LIMIT = 15;
/** Cuánto vale una búsqueda guardada de YouTube. */
const CACHE_DAYS = 7;

type Fallback = "no_key" | "quota" | "error";

class QuotaError extends Error {}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function cached(hash: string): Promise<Track[] | null> {
  const since = new Date(Date.now() - CACHE_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin.from("music_search_cache").select("tracks")
    .eq("query_hash", hash).gt("created_at", since).maybeSingle();
  if (error) console.error("[music-search] cache", error.message);
  return Array.isArray(data?.tracks) ? data.tracks as Track[] : null;
}

async function remember(hash: string, tracks: Track[]): Promise<void> {
  const { error } = await admin.from("music_search_cache")
    .upsert({ query_hash: hash, tracks, created_at: new Date().toISOString() });
  if (error) console.error("[music-search] cache", error.message);
}

interface Track {
  title: string;
  artist: string;
  source: "youtube" | "preview";
  url: string;
  artworkUrl: string | null;
  durationSec: number | null;
}

/** YouTube devuelve los títulos con entidades HTML (&amp;, &#39;…). */
function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

const clip = (text: unknown, max: number) => (typeof text === "string" ? decode(text).trim().slice(0, max) : "");

async function searchYouTube(query: string, signal: AbortSignal): Promise<Track[]> {
  const params = new URLSearchParams({
    part: "snippet", type: "video", videoCategoryId: "10", videoEmbeddable: "true", safeSearch: "moderate",
    maxResults: String(LIMIT), q: query, key: YOUTUBE_API_KEY,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal });
  if (!res.ok) {
    const problem = await res.text().catch(() => "");
    if (res.status === 403 && /quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(problem)) throw new QuotaError("youtube quota");
    throw new Error(`youtube ${res.status}`);
  }
  const body = await res.json() as { items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }> };
  return (body.items ?? []).flatMap((item) => {
    const id = item.id?.videoId ?? "";
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return [];
    const title = clip(item.snippet?.title, 200);
    if (!title) return [];
    return [{
      title,
      artist: clip(item.snippet?.channelTitle, 200).replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, ""),
      source: "youtube" as const,
      url: `https://www.youtube.com/watch?v=${id}`,
      artworkUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      durationSec: null,
    }];
  });
}

async function searchItunes(query: string, signal: AbortSignal): Promise<Track[]> {
  const params = new URLSearchParams({ term: query, media: "music", entity: "song", limit: String(LIMIT), country: ITUNES_COUNTRY });
  const res = await fetch(`https://itunes.apple.com/search?${params}`, { signal });
  if (!res.ok) throw new Error(`itunes ${res.status}`);
  const body = await res.json() as { results?: Array<Record<string, unknown>> };
  return (body.results ?? []).flatMap((r) => {
    const preview = typeof r.previewUrl === "string" ? r.previewUrl : "";
    const title = clip(r.trackName, 200);
    if (!title || !/^https:\/\/audio-ssl\.itunes\.apple\.com\/\S+$/.test(preview) || preview.length > 500) return [];
    const art = typeof r.artworkUrl100 === "string" ? r.artworkUrl100.replace(/\/100x100bb\./, "/300x300bb.") : "";
    return [{
      title,
      artist: clip(r.artistName, 200),
      source: "preview" as const,
      url: preview,
      artworkUrl: /^https:\/\/is[0-9]+-ssl\.mzstatic\.com\/\S+$/.test(art) && art.length <= 500 ? art : null,
      durationSec: typeof r.trackTimeMillis === "number" ? Math.round(r.trackTimeMillis / 1000) : null,
    }];
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  try {
    const caller = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
      auth: { persistSession: false },
    });
    const { data: userData } = await caller.auth.getUser();
    if (!userData.user) return json({ error: "Sesión no válida" }, 401);
    const { data: allowed } = await caller.rpc("has_permission", { p_permission: "dedications.use" });
    if (allowed !== true) return json({ error: "No tienes permiso para hacer esto" }, 403);
    // Cuida la cuota diaria de YouTube: 30 búsquedas cada 10 minutos por persona.
    if (!(await allow(admin, `music-search:user:${userData.user.id}`, 30, "10 minutes"))) {
      return json({ error: TOO_MANY }, 429);
    }

    const body = await req.json().catch(() => ({})) as { query?: unknown };
    const query = typeof body.query === "string" ? body.query.replace(/\s+/g, " ").trim().slice(0, 100) : "";
    if (query.length < 2) return json({ error: "Escribe al menos 2 letras." }, 400);

    let fallback: Fallback = "no_key";
    if (YOUTUBE_API_KEY) {
      const hash = await sha256(query.toLowerCase());
      const hit = await cached(hash);
      if (hit) return json({ provider: "youtube", tracks: hit });
      try {
        const tracks = await searchYouTube(query, AbortSignal.timeout(8000));
        if (tracks.length) await remember(hash, tracks);
        return json({ provider: "youtube", tracks });
      } catch (error) {
        // Cuota del día agotada o YouTube caído: sigue con iTunes.
        fallback = error instanceof QuotaError ? "quota" : "error";
        console.error("[music-search] youtube", error instanceof Error ? error.message : error);
      }
    }
    return json({ provider: "itunes", fallback, tracks: await searchItunes(query, AbortSignal.timeout(8000)) });
  } catch (error) {
    console.error("[music-search]", error instanceof Error ? error.message : error);
    return json({ error: "No se pudo buscar ahora. Inténtalo en un momento." }, 502);
  }
});
