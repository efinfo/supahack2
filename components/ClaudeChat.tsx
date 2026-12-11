"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mediaUrl, type VideoRow } from "@/lib/supabase";
import { trackById } from "@/lib/synth";
import { recordarVideo } from "@/components/MisVideos";

const IDEAS = ["Hazlo más divertido", "Ponle música de fiesta", "Más lento y en 16:9", "Cambia el título"];

type Cambio = {
  reply: string;
  title: string;
  photos: { path: string; caption: string }[];
  track: string;
  seconds: number;
  aspect: string;
};

// Chat para pedirle cambios a Claude; cada cambio crea una versión nueva con su propia liga.
export default function ClaudeChat({ video }: { video: VideoRow }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");

  const send = async (mensaje: string) => {
    if (!mensaje.trim() || busy) return;
    setBusy(true);
    setError("");
    setReply("");
    try {
      const segundos = Math.round((video.beats_per_photo * 60) / Number(video.bpm));
      const { data, error } = await supabase.functions.invoke("editar", {
        body: {
          mensaje,
          fotos: video.photos,
          titulo: video.title,
          musica: video.track,
          segundos,
          formato: video.aspect,
        },
      });
      if (error) throw error;
      const c = data as Cambio;

      // La música: se conserva la actual salvo que Claude elija otra de la lista.
      let track = video.track;
      let audio_path = video.audio_path;
      let bpm = Number(video.bpm);
      let beat_offset = Number(video.beat_offset);
      if (c.track !== "igual") {
        const t = trackById(c.track);
        track = t.id;
        audio_path = t.audio ?? null;
        bpm = t.bpm;
        beat_offset = t.offset ?? 0;
      }

      const id = crypto.randomUUID();
      const { error: e2 } = await supabase.from("videos").insert({
        id,
        title: c.title,
        photos: c.photos.map((p) => ({ path: p.path, caption: p.caption || undefined })),
        track,
        audio_path,
        bpm,
        beat_offset,
        aspect: c.aspect,
        beats_per_photo: Math.max(4, Math.round((c.seconds * bpm) / 60 / 4) * 4),
      });
      if (e2) throw e2;
      recordarVideo({ id, title: c.title, cover: mediaUrl(c.photos[0].path) });
      setReply(c.reply);
      setText("");
      router.push(`/v/${id}`);
    } catch {
      setError("Claude no pudo hacer el cambio; intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/5 p-4">
      <h2 className="text-base font-bold">✳️ Pídele cambios a Claude</h2>
      <div className="flex flex-wrap gap-2">
        {IDEAS.map((idea) => (
          <button key={idea} onClick={() => send(idea)} disabled={busy} className="rounded-full border border-white/15 px-3 py-1.5 text-sm text-white/80 disabled:opacity-40">
            {idea}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder="Ej. pon la foto de la playa al final"
          className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-3 text-base outline-none placeholder:text-white/40 focus:border-emerald-400"
        />
        <button disabled={busy || !text.trim()} className="rounded-xl bg-emerald-400 px-4 font-bold text-black disabled:opacity-40">
          {busy ? "…" : "Enviar"}
        </button>
      </form>
      {busy ? <p className="animate-pulse text-sm text-emerald-300">Claude está editando tu fotovideo…</p> : null}
      {reply ? <p className="rounded-xl bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">{reply}</p> : null}
      {error ? <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</p> : null}
    </section>
  );
}
