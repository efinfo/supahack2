"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { TRACKS, trackById } from "@/lib/synth";

const MAX_FOTOS = 8;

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

      // Claude ve las fotos y propone título, orden y pies. Si falla, el fotovideo sale igual.
      setStatus("Claude está viendo tus fotos…");
      let finalTitle = title.trim();
      let finalPhotos: { path: string; caption?: string }[] = paths.map((path) => ({ path }));
      try {
        const { data, error } = await Promise.race([
          supabase.functions.invoke("describir", { body: { id, count: paths.length } }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("tiempo agotado")), 50_000)),
        ]);
        if (error) throw error;
        const ai = data as { title: string; photos: { index: number; caption: string }[] };
        if (!finalTitle && ai.title) finalTitle = ai.title;
        if (Array.isArray(ai.photos) && ai.photos.length === paths.length) {
          finalPhotos = ai.photos.map((p) => ({ path: paths[p.index], caption: p.caption || undefined }));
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
        // Segundos por foto convertidos a compases completos de 4 pulsos, para cortar en el beat.
        beats_per_photo: Math.max(4, Math.round((beats * bpm) / 60 / 4) * 4),
      });
      if (error) throw error;
      router.push(`/v/${id}`);
    } catch (e) {
      setStatus("");
      setError(e instanceof Error ? e.message : "Algo falló; intenta de nuevo.");
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-6">
      <Link href="/" className="text-sm text-white/60">← supahack</Link>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">1. Tus fotos</h2>
        <div className="grid grid-cols-4 gap-2">
          {photos.map((p, k) => (
            <button key={p.preview} onClick={() => remove(k)} className="relative aspect-square overflow-hidden rounded-xl" aria-label={`Quitar foto ${k + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.preview} alt="" className="h-full w-full object-cover" />
              <span className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs">✕</span>
            </button>
          ))}
          {photos.length < MAX_FOTOS ? (
            <label className="flex aspect-square cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-white/30 text-3xl text-white/60">
              +
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          ) : null}
        </div>
        {loading > 0 ? (
          <p className="animate-pulse rounded-xl bg-emerald-400/15 px-3 py-2 text-sm font-semibold text-emerald-300">
            Preparando {loading} foto{loading === 1 ? "" : "s"}… si están en iCloud puede tardar un poco.
          </p>
        ) : (
          <p className="text-sm text-white/50">Hasta {MAX_FOTOS} fotos. Toca una para quitarla.</p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">2. La música</h2>
        <div className="grid grid-cols-3 gap-2">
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
        <label className={`cursor-pointer rounded-xl border px-3 py-3 text-center text-sm font-semibold ${song ? "border-emerald-400 bg-emerald-400/15" : "border-white/15 bg-white/5"}`}>
          {song ? `🎵 ${song.name}` : "O sube tu canción"}
          <input type="file" accept="audio/*" className="hidden" onChange={(e) => setSong(e.target.files?.[0] ?? null)} />
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">3. El ritmo</h2>
        <div className="grid grid-cols-3 gap-2">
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
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder="Título (opcional)"
          className="rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-base outline-none placeholder:text-white/40 focus:border-emerald-400"
        />
      </section>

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
