"use client";

import { useEffect, useRef, useState } from "react";
import { startSynth } from "@/lib/synth";

export type PlayerVideo = {
  title: string;
  photos: { url: string; caption?: string }[];
  track: string;
  bpm: number;
  beatOffset: number;
  beatsPerPhoto: number;
  audioUrl?: string | null;
  aspect?: string;
};

// Formatos de salida: ancho/alto del cuadro.
const ASPECTS: Record<string, string> = { "16:9": "16 / 9", "1:1": "1 / 1", "4:5": "4 / 5", "9:16": "9 / 16" };

type Clock =
  | { kind: "synth"; ctx: AudioContext; startAt: number; stop: () => void }
  | { kind: "audio"; el: HTMLAudioElement };

// Movimientos de cámara; p va de 0 a 1 durante cada foto.
export const MOVES: ((p: number) => { s: number; x: number; y: number })[] = [
  (p) => ({ s: 1.04 + 0.1 * p, x: 0, y: 0 }),
  (p) => ({ s: 1.12, x: 2.5 - 5 * p, y: 0 }),
  (p) => ({ s: 1.14 - 0.1 * p, x: 0, y: 0 }),
  (p) => ({ s: 1.12, x: -2.5 + 5 * p, y: 0 }),
  (p) => ({ s: 1.12, x: 0, y: 2.5 - 5 * p }),
];

export default function Player({ video }: { video: PlayerVideo }) {
  const [playing, setPlaying] = useState(false);
  const [idx, setIdx] = useState(0);
  const [full, setFull] = useState(false);
  const imgs = useRef<(HTMLImageElement | null)[]>([]);
  const layers = useRef<(HTMLDivElement | null)[]>([]);
  const box = useRef<HTMLDivElement | null>(null);
  // Fotos que no caben en el cuadro sin recortar mucho: se muestran completas sobre un fondo difuminado.
  const [whole, setWhole] = useState<boolean[]>([]);
  const wholeRef = useRef<boolean[]>([]);

  const decide = () => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !r.height) return;
    const frame = r.width / r.height;
    const next = imgs.current.map((el) => {
      if (!el || !el.naturalWidth) return false;
      const ar = el.naturalWidth / el.naturalHeight;
      return 1 - Math.min(ar / frame, frame / ar) > 0.05; // cualquier recorte notable: mejor la foto completa
    });
    wholeRef.current = next;
    setWhole(next);
  };
  const flash = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const clock = useRef<Clock | null>(null);

  const n = video.photos.length;
  const bpp = video.beatsPerPhoto;

  useEffect(() => {
    let raf = 0;
    let last = -1;
    const t0 = performance.now();
    let vueltas = 0; // segundos acumulados cada vez que la canción vuelve a empezar
    let prevAudio = 0;
    let base = 0;
    let perf0 = performance.now();
    const beatDur = 60 / video.bpm;

    const tick = () => {
      const c = clock.current;
      let t: number;
      if (c?.kind === "synth") t = c.ctx.currentTime - c.startAt;
      else if (c?.kind === "audio") {
        // Cuando la canción se repite, el reloj no regresa: las fotos siguen su curso.
        const now = c.el.currentTime;
        if (now + 1 < prevAudio) vueltas += Math.round(prevAudio / beatDur) * beatDur;
        prevAudio = now;
        // El reloj del <audio> avanza a saltos; se usa uno fluido y solo se corrige si se desfasa.
        const real = vueltas + now;
        const fluido = base + (performance.now() - perf0) / 1000;
        if (c.el.paused || Math.abs(fluido - real) > 0.15) {
          base = real;
          perf0 = performance.now();
          t = real - video.beatOffset;
        } else t = fluido - video.beatOffset;
      }
      else t = (performance.now() - t0) / 1000; // vista previa sin sonido
      if (t < 0) t = 0;

      const beat = t / beatDur;
      const pos = beat / bpp;
      const i = Math.floor(pos) % n;
      const p = pos - Math.floor(pos);
      // Movimiento continuo y lento, sin golpes: lo que va al ritmo es el cambio de foto.
      const m = MOVES[i % MOVES.length](p);
      // Fundido de 1.2 s entre fotos: la anterior se queda debajo mientras entra la nueva.
      const f = Math.min(1, (p * bpp * beatDur) / 1.2);
      const fade = f * f * (3 - 2 * f);
      const prev = pos >= 1 && fade < 1 && n > 1 ? (i - 1 + n) % n : -1;
      // La foto anterior sigue moviéndose mientras se desvanece, para que no se congele.
      const pm = prev >= 0 ? MOVES[prev % MOVES.length](1 + p) : null;

      // Las fotos completas se mueven menos, para no recortar caras ni orillas.
      const tf = (k: number, mv: { s: number; x: number; y: number }) =>
        wholeRef.current[k]
          ? `translate(${mv.x * 0.4}%, ${mv.y * 0.4}%) scale(${1 + (mv.s - 1.14) * 0.5})`
          : `translate(${mv.x}%, ${mv.y}%) scale(${mv.s})`;
      layers.current.forEach((layer, k) => {
        const el = imgs.current[k];
        if (!layer || !el) return;
        if (k === i) {
          layer.style.zIndex = "2";
          layer.style.opacity = String(pos < 1 ? 1 : fade);
          el.style.transform = tf(k, m);
        } else if (k === prev && pm) {
          layer.style.zIndex = "1";
          layer.style.opacity = "1";
          el.style.transform = tf(k, pm);
        } else {
          layer.style.zIndex = "0";
          layer.style.opacity = "0";
        }
      });
      if (flash.current) flash.current.style.opacity = "0";
      if (i !== last) {
        last = i;
        setIdx(i);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [video, playing, n, bpp]);

  const starting = useRef(false);

  // Calla todo: el reloj activo, el <audio> y el contexto de audio completo.
  const silence = () => {
    const c = clock.current;
    if (c?.kind === "synth") c.stop();
    audioRef.current?.pause();
    ctxRef.current?.suspend().catch(() => {});
    clock.current = null;
  };

  const stop = () => {
    silence();
    setPlaying(false);
  };

  const play = async () => {
    // Un segundo toque mientras arranca no debe encimar otra música.
    if (starting.current) return;
    starting.current = true;
    silence();
    try {
      if (video.audioUrl && audioRef.current) {
        const el = audioRef.current;
        el.currentTime = 0;
        await el.play();
        clock.current = { kind: "audio", el };
      } else {
        const Ctx: typeof AudioContext =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = ctxRef.current ?? new Ctx();
        ctxRef.current = ctx;
        await ctx.resume();
        const startAt = ctx.currentTime + 0.12;
        const stopSynth = startSynth(ctx, video.track, startAt);
        clock.current = { kind: "synth", ctx, startAt, stop: stopSynth };
      }
      setPlaying(true);
    } catch {
      clock.current = null;
      setPlaying(false);
    } finally {
      starting.current = false;
    }
  };

  // Al salir de la página, que no se quede sonando.
  useEffect(() => {
    const audio = audioRef.current;
    const callar = () => {
      const c = clock.current;
      if (c?.kind === "synth") c.stop();
      audio?.pause();
      ctxRef.current?.suspend().catch(() => {});
      clock.current = null;
      setPlaying(false);
    };
    // También se calla al cambiar de pestaña o salir de la app.
    const onHide = () => document.hidden && callar();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", callar);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", callar);
      const c = clock.current;
      if (c?.kind === "synth") c.stop();
      audio?.pause();
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
    };
  }, []);

  // Al entrar o salir de pantalla completa cambia el cuadro: se vuelve a decidir el encuadre.
  useEffect(() => {
    decide();
    window.addEventListener("resize", decide);
    return () => window.removeEventListener("resize", decide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  const caption = video.photos[idx]?.caption;

  return (
    <div
      className={
        full
          ? "fixed inset-0 z-50 overflow-hidden bg-black select-none"
          : `relative mx-auto w-full overflow-hidden rounded-3xl bg-black shadow-2xl select-none ${video.aspect === "9:16" ? "max-w-[42vh]" : ""}`
      }
      style={full ? undefined : { aspectRatio: ASPECTS[video.aspect ?? "4:5"] ?? "4 / 5" }}
      onClick={playing ? stop : play}
      ref={box}
      role="button"
      aria-label={playing ? "Detener" : "Reproducir con música"}
    >
      {video.photos.map((ph, k) => (
        <div
          key={ph.url}
          ref={(el) => {
            layers.current[k] = el;
          }}
          className="absolute inset-0 overflow-hidden bg-black"
          style={{ opacity: k === 0 ? 1 : 0 }}
        >
          {whole[k] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={ph.url} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-2xl" draggable={false} />
          ) : null}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={(el) => {
              imgs.current[k] = el;
            }}
            src={ph.url}
            alt={ph.caption ?? `Foto ${k + 1}`}
            onLoad={decide}
            className={`absolute inset-0 h-full w-full will-change-transform ${whole[k] ? "object-contain" : "object-cover object-[50%_30%]"}`}
            draggable={false}
          />
        </div>
      ))}
      <div ref={flash} className="pointer-events-none absolute inset-0 z-[3] bg-white" style={{ opacity: 0 }} />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[4] bg-gradient-to-b from-black/70 to-transparent p-4 pb-10">
        <h2 className="pr-40 text-xl font-extrabold leading-tight text-white drop-shadow">{video.title}</h2>
      </div>

      {caption ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] bg-gradient-to-t from-black/80 to-transparent p-4 pt-10">
          <p className="text-base font-medium text-white drop-shadow">{caption}</p>
        </div>
      ) : null}

      <button
        onClick={(e) => {
          e.stopPropagation();
          setFull((f) => !f);
        }}
        aria-label={full ? "Salir de pantalla completa" : "Pantalla completa"}
        className="absolute right-3 top-3 z-[6] rounded-full bg-black/60 px-3 py-1.5 text-sm font-bold text-white"
      >
        {full ? "✕ Salir" : "⛶ Pantalla completa"}
      </button>

      {!playing ? (
        <div className="absolute inset-0 z-[5] flex items-center justify-center bg-black/25">
          <span className="flex items-center gap-2 rounded-full bg-white px-6 py-3 text-base font-bold text-black shadow-xl">
            ▶ Tocar con música
          </span>
        </div>
      ) : null}

      {video.audioUrl ? (
        <audio ref={audioRef} src={video.audioUrl} loop playsInline preload="auto" />
      ) : null}
    </div>
  );
}
