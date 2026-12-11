"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase, mediaUrl } from "@/lib/supabase";
import { TRACKS, trackById } from "@/lib/synth";
import { recordarVideo } from "@/components/MisVideos";

const FORMATOS = [
  { id: "4:5", label: "4:5", hint: "Feed" },
  { id: "1:1", label: "1:1", hint: "Cuadrado" },
  { id: "16:9", label: "16:9", hint: "Horizontal" },
  { id: "9:16", label: "9:16", hint: "Vertical" },
];

const MAX_FOTOS = 15;

type Picked = { blob: Blob; preview: string };

// Reduce la foto a máximo 1280 px y la convierte a JPEG antes de subirla.
async function resize(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo leer la foto"))), "image/jpeg", 0.8),
  );
}

// Sube un archivo con reintentos: la red puede cortar la conexión a medias.
async function subir(path: string, body: Blob, contentType: string) {
  let last: unknown;
  for (let n = 0; n < 3; n++) {
    const { error } = await supabase.storage.from("media").upload(path, body, { contentType });
    // Si un intento anterior sí llegó, el archivo ya existe y eso cuenta como éxito.
    if (!error || /exists|duplicate/i.test(error.message)) return;
    last = error;
    await new Promise((r) => setTimeout(r, 800));
  }
  throw last;
}

const SPEEDS = [
  { beats: 3, label: "Rápido · 3 s" },
  { beats: 6, label: "Normal · 6 s" },
  { beats: 9, label: "Lento · 9 s" },
];

export default function Crear() {
  const router = useRouter();
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [track, setTrack] = useState(TRACKS[0].id);
  const [song, setSong] = useState<File | null>(null);
  const [beats, setBeats] = useState(6); // segundos por foto
  const [title, setTitle] = useState("");
  const [aspect, setAspect] = useState("4:5");
  const [contexto, setContexto] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(0);
  const busy = status !== "";

  const onPhotos = async (files: FileList | null) => {
    if (!files) return;
    setError("");
    const room = MAX_FOTOS - photos.length;
    const list = Array.from(files).slice(0, room);
    // Cada foto aparece en cuanto está lista; las de iCloud pueden tardar en bajar.
    setLoading(list.length);
    for (const f of list) {
      try {
        const blob = await resize(f);
        setPhotos((prev) => [...prev, { blob, preview: URL.createObjectURL(blob) }]);
      } catch {
        setError("Una de las fotos no se pudo leer; prueba con otra.");
      }
      setLoading((n) => n - 1);
    }
    setLoading(0);
  };

  const remove = (k: number) => setPhotos((prev) => prev.filter((_, i) => i !== k));

  // Mueve una foto un lugar; la primera es la portada.
  const move = (k: number, d: number) =>
    setPhotos((prev) => {
      const j = k + d;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[k], next[j]] = [next[j], next[k]];
      return next;
    });

  const create = async () => {
    setError("");
    try {
      const id = crypto.randomUUID();
      let subidas = 0;
      setStatus(`Subiendo fotos 0/${photos.length}…`);
      const paths = await Promise.all(
        photos.map(async (p, i) => {
          const path = `${id}/${i}.jpg`;
          await subir(path, p.blob, "image/jpeg");
          subidas++;
          setStatus(`Subiendo fotos ${subidas}/${photos.length}…`);
          return path;
        }),
      );

      let audio_path: string | null = null;
      const chosen = trackById(track);
      let bpm = chosen.bpm;
      let beat_offset = 0;
      if (!song && chosen.audio) {
        audio_path = chosen.audio;
        beat_offset = chosen.offset ?? 0;
      }
      if (song) {
        setStatus("Subiendo canción…");
        const ext = (song.name.split(".").pop() || "mp3").toLowerCase();
        audio_path = `${id}/cancion.${ext}`;
        await subir(audio_path, song, song.type || "audio/mpeg");
        bpm = 120;
      }

      // Claude ve las fotos y propone título y pies; el orden lo decide quien las eligió.
      setStatus("Claude está viendo tus fotos…");
      let finalTitle = title.trim();
      let finalPhotos: { path: string; caption?: string }[] = paths.map((path) => ({ path }));
      try {
        const { data, error } = await Promise.race([
          supabase.functions.invoke("describir", { body: { id, count: paths.length, contexto: contexto.trim() || undefined } }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("tiempo agotado")), 50_000)),
        ]);
        if (error) throw error;
        const ai = data as { title: string; photos: { index: number; caption: string }[] };
        if (!finalTitle && ai.title) finalTitle = ai.title;
        if (Array.isArray(ai.photos) && ai.photos.length === paths.length) {
          finalPhotos = paths.map((path, i) => ({
            path,
            caption: ai.photos.find((p) => p.index === i)?.caption || undefined,
          }));
        }
      } catch (e) {
        console.warn("Claude no pudo describir las fotos:", e);
      }

      setStatus("Armando tu fotovideo…");
      const { error } = await supabase.from("videos").insert({
        id,
        title: finalTitle || "Mi fotovideo",
        photos: finalPhotos,
        track: song ? "propia" : track,
        audio_path,
        bpm,
        beat_offset,
        aspect,
        // Segundos por foto convertidos a compases completos de 4 pulsos, para cortar en el beat.
        beats_per_photo: Math.max(4, Math.round((beats * bpm) / 60 / 4) * 4),
      });
      if (error) throw error;
      recordarVideo({ id, title: finalTitle || "Mi fotovideo", cover: mediaUrl(paths[0]) });
      router.push(`/v/${id}`);
    } catch (e) {
      setStatus("");
      setError(e instanceof Error ? e.message : "Algo falló; intenta de nuevo.");
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-6">
      <Link href="/" className="text-sm text-white/60">← supahack</Link>

      {/* Primero lo que le da sentido al fotovideo: título y de qué son las fotos. */}
      <section className="flex flex-col gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder="Título (si lo dejas vacío, lo pone Claude)"
          className="rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-base font-semibold outline-none placeholder:font-normal placeholder:text-white/40 focus:border-emerald-400"
        />
        <input
          value={contexto}
          onChange={(e) => setContexto(e.target.value)}
          maxLength={200}
          placeholder="¿De qué son? Ej. vuelo sobre el Periférico y Chapultepec"
          className="rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-base outline-none placeholder:text-white/40 focus:border-emerald-400"
        />
      </section>

      <details open className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold [&::-webkit-details-marker]:hidden">
          <span>1. Tus fotos</span>
          <span className="flex items-center gap-2 text-sm font-normal text-white/60">{photos.length} de {MAX_FOTOS}<span className="transition-transform group-open:rotate-180">▾</span></span>
        </summary>
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
          {photos.map((p, k) => (
            <div key={p.preview} className="flex flex-col gap-1">
              <div className={`relative aspect-square overflow-hidden rounded-xl ${k === 0 ? "ring-2 ring-emerald-400" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt="" className="h-full w-full object-cover" />
                <span className="absolute left-1 top-1 rounded-full bg-black/75 px-1.5 text-xs font-bold">{k === 0 ? "1 · Portada" : k + 1}</span>
                <button onClick={() => remove(k)} aria-label={`Quitar foto ${k + 1}`} className="absolute right-1 top-1 rounded-full bg-black/75 px-1.5 text-xs">✕</button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button onClick={() => move(k, -1)} disabled={k === 0} aria-label={`Mover foto ${k + 1} antes`} className="rounded-lg bg-white/10 py-1 text-sm disabled:opacity-25">◀</button>
                <button onClick={() => move(k, 1)} disabled={k === photos.length - 1} aria-label={`Mover foto ${k + 1} después`} className="rounded-lg bg-white/10 py-1 text-sm disabled:opacity-25">▶</button>
              </div>
            </div>
          ))}
          {photos.length < MAX_FOTOS ? (
            <label className="flex aspect-square cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-white/30 text-3xl text-white/60">
              +
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          ) : null}
        </div>
        {loading > 0 ? (
          <p className="mt-2 animate-pulse rounded-xl bg-emerald-400/15 px-3 py-2 text-sm font-semibold text-emerald-300">
            Preparando {loading} foto{loading === 1 ? "" : "s"}… si están en iCloud puede tardar un poco.
          </p>
        ) : (
          <p className="mt-2 text-sm text-white/50">Hasta {MAX_FOTOS} fotos. La 1 es la portada; muévelas con ◀ ▶.</p>
        )}
      </details>

      <details className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold [&::-webkit-details-marker]:hidden">
          <span>2. La música</span>
          <span className="flex items-center gap-2 text-sm font-normal text-white/60">{song ? song.name.slice(0, 18) : trackById(track).name}<span className="transition-transform group-open:rotate-180">▾</span></span>
        </summary>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {TRACKS.map((t) => (
            <button
              key={t.id}
              onClick={() => { setTrack(t.id); setSong(null); }}
              className={`rounded-xl border px-2 py-3 text-sm font-semibold ${!song && track === t.id ? "border-emerald-400 bg-emerald-400/15" : "border-white/15 bg-white/5"}`}
            >
              <span className="block text-2xl">{t.emoji}</span>
              {t.name}
            </button>
          ))}
        </div>
        <label className={`mt-2 block cursor-pointer rounded-xl border px-3 py-3 text-center text-sm font-semibold ${song ? "border-emerald-400 bg-emerald-400/15" : "border-white/15 bg-white/5"}`}>
          {song ? `🎵 ${song.name}` : "O sube tu canción"}
          <input type="file" accept="audio/*" className="hidden" onChange={(e) => setSong(e.target.files?.[0] ?? null)} />
        </label>
      </details>

      <details className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold [&::-webkit-details-marker]:hidden">
          <span>3. El ritmo</span>
          <span className="flex items-center gap-2 text-sm font-normal text-white/60">{beats} s por foto<span className="transition-transform group-open:rotate-180">▾</span></span>
        </summary>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {SPEEDS.map((s) => (
            <button
              key={s.beats}
              onClick={() => setBeats(s.beats)}
              className={`rounded-xl border px-2 py-3 text-sm font-semibold ${beats === s.beats ? "border-emerald-400 bg-emerald-400/15" : "border-white/15 bg-white/5"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </details>

      <details className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold [&::-webkit-details-marker]:hidden">
          <span>4. El formato</span>
          <span className="flex items-center gap-2 text-sm font-normal text-white/60">{aspect}<span className="transition-transform group-open:rotate-180">▾</span></span>
        </summary>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {FORMATOS.map((f) => (
            <button
              key={f.id}
              onClick={() => setAspect(f.id)}
              className={`rounded-xl border px-1 py-2 text-sm font-semibold ${aspect === f.id ? "border-emerald-400 bg-emerald-400/15" : "border-white/15 bg-white/5"}`}
            >
              {f.label}
              <span className="block text-[11px] font-normal text-white/50">{f.hint}</span>
            </button>
          ))}
        </div>
      </details>

      {error ? <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</p> : null}

      <button
        onClick={create}
        disabled={busy || loading > 0 || photos.length === 0}
        className="rounded-full bg-emerald-400 px-6 py-4 text-lg font-extrabold text-black disabled:opacity-40"
      >
        {busy ? status : "Hacer mi fotovideo"}
      </button>
    </main>
  );
}
