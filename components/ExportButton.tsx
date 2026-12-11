"use client";

import { useRef, useState } from "react";
import { MOVES, type PlayerVideo } from "@/components/Player";
import { startSynth } from "@/lib/synth";

const SIZES: Record<string, [number, number]> = {
  "4:5": [720, 900],
  "1:1": [720, 720],
  "16:9": [1280, 720],
  "9:16": [720, 1280],
};
const MIMES = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
const MAX_SEGUNDOS = 90;

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo cargar una foto"));
    img.src = url;
  });

// Parte un texto en renglones que quepan en el ancho dado.
function wrap(c: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    const next = line ? `${line} ${w}` : w;
    if (c.measureText(next).width > max && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

// Graba el fotovideo en tiempo real (imagen + música) y lo deja listo para guardar.
export default function ExportButton({ video }: { video: PlayerVideo }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState(-1); // -1 sin grabar, 0..1 grabando
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [W, H] = SIZES[video.aspect ?? "4:5"] ?? SIZES["4:5"];

  const record = async () => {
    setError("");
    setFile(null);
    const mime = typeof MediaRecorder !== "undefined" ? MIMES.find((m) => MediaRecorder.isTypeSupported(m)) : undefined;
    const canvas = canvasRef.current;
    if (!mime || !canvas || !canvas.captureStream) {
      setError("Este navegador no puede grabar el video; prueba en Safari o Chrome actualizados.");
      return;
    }
    setProgress(0);
    let actx: AudioContext | null = null;
    try {
      const Ctx: typeof AudioContext =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      actx = new Ctx();
      await actx.resume(); // dentro del toque, para que iOS deje sonar

      const imgs = await Promise.all(video.photos.map((p) => loadImage(p.url)));
      const dest = actx.createMediaStreamDestination();
      let buffer: AudioBuffer | null = null;
      if (video.audioUrl) {
        const data = await (await fetch(video.audioUrl)).arrayBuffer();
        buffer = await actx.decodeAudioData(data);
      }

      const c = canvas.getContext("2d")!;
      const n = imgs.length;
      const bpp = video.beatsPerPhoto;
      const beatDur = 60 / video.bpm;
      const total = Math.min(MAX_SEGUNDOS, n * bpp * beatDur);

      const drawPhoto = (img: HTMLImageElement, m: { s: number; x: number; y: number }, alpha: number) => {
        const ar = img.width / img.height;
        const frame = W / H;
        // Igual que en pantalla: si recortar quitaría más del 15 %, la foto va completa sobre su propio fondo.
        const whole = 1 - Math.min(ar / frame, frame / ar) > 0.05;
        c.save();
        c.globalAlpha = alpha;
        if (whole) {
          const kb = Math.max(W / img.width, H / img.height) * 1.25;
          c.fillStyle = "#000";
          c.fillRect(0, 0, W, H);
          c.save();
          c.globalAlpha = alpha * 0.45;
          c.filter = "blur(28px)";
          c.drawImage(img, W / 2 - (img.width * kb) / 2, H / 2 - (img.height * kb) / 2, img.width * kb, img.height * kb);
          c.restore();
          c.globalAlpha = alpha;
          const k = Math.min(W / img.width, H / img.height) * (1 + (m.s - 1.14) * 0.5);
          c.translate(W / 2 + (m.x * 0.4 / 100) * W, H / 2 + (m.y * 0.4 / 100) * H);
          c.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
        } else {
          const k = Math.max(W / img.width, H / img.height) * m.s;
          c.translate(W / 2 + (m.x / 100) * W, H / 2 + (m.y / 100) * H);
          c.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
        }
        c.restore();
      };

      const draw = (t: number) => {
        const pos = t / beatDur / bpp;
        const i = Math.floor(pos) % n;
        const p = pos - Math.floor(pos);
        const f = Math.min(1, (p * bpp * beatDur) / 1.2);
        const fade = f * f * (3 - 2 * f);
        c.fillStyle = "#000";
        c.fillRect(0, 0, W, H);
        if (pos >= 1 && fade < 1 && n > 1) {
          const prev = (i - 1 + n) % n;
          drawPhoto(imgs[prev], MOVES[prev % MOVES.length](1 + p), 1);
        }
        drawPhoto(imgs[i], MOVES[i % MOVES.length](p), pos < 1 ? 1 : fade);

        // Título arriba y pie de foto abajo, sobre un degradado para que se lean.
        const top = c.createLinearGradient(0, 0, 0, H * 0.22);
        top.addColorStop(0, "rgba(0,0,0,0.7)");
        top.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = top;
        c.fillRect(0, 0, W, H * 0.22);
        c.fillStyle = "#fff";
        c.textBaseline = "top";
        c.font = "800 38px system-ui, -apple-system, sans-serif";
        wrap(c, video.title, W - 64).forEach((line, k) => c.fillText(line, 32, 30 + k * 44));

        const caption = video.photos[i]?.caption;
        if (caption) {
          const bottom = c.createLinearGradient(0, H * 0.74, 0, H);
          bottom.addColorStop(0, "rgba(0,0,0,0)");
          bottom.addColorStop(1, "rgba(0,0,0,0.8)");
          c.fillStyle = bottom;
          c.fillRect(0, H * 0.74, W, H * 0.26);
          c.fillStyle = "#fff";
          c.font = "500 30px system-ui, -apple-system, sans-serif";
          const lines = wrap(c, caption, W - 64);
          lines.forEach((line, k) => c.fillText(line, 32, H - 36 - (lines.length - k) * 38));
        }
      };

      draw(0);
      const stream = canvas.captureStream(30);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime.split(";")[0] }));
      });

      const startAt = actx.currentTime + 0.15;
      let stopSynth: (() => void) | null = null;
      let source: AudioBufferSourceNode | null = null;
      if (buffer) {
        source = actx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(dest);
        source.start(startAt);
      } else {
        stopSynth = startSynth(actx, video.track, startAt, dest);
      }
      const offset = buffer ? video.beatOffset : 0;
      recorder.start(1000);

      await new Promise<void>((resolve) => {
        const tick = () => {
          const t = actx!.currentTime - startAt;
          if (t >= total) return resolve();
          draw(Math.max(0, t - offset));
          setProgress(Math.max(0, t / total));
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      recorder.stop();
      stopSynth?.();
      source?.stop();
      const blob = await done;
      const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
      const f = new File([blob], `fotovideo.${ext}`, { type: blob.type });
      setFile(f);
      setUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo grabar el video.");
    } finally {
      actx?.close();
      setProgress(-1);
    }
  };

  // En teléfono y tableta abre la hoja de compartir, donde está "Guardar video" (va a Fotos).
  // En computadora descarga el archivo.
  const save = async () => {
    if (!file) return;
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    if (tactil && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: video.title });
        setHint("En la hoja de compartir elige «Guardar video» para que quede en Fotos.");
        return;
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setHint(`Se descargó ${file.name}. Ábrelo o arrástralo a Fotos para guardarlo ahí.`);
  };

  const recording = progress >= 0;
  return (
    <section className="flex flex-col gap-2">
      <canvas ref={canvasRef} width={W} height={H} className={recording ? "w-full rounded-2xl" : "hidden"} />
      {file ? (
        <button onClick={save} className="rounded-full bg-white px-6 py-3 text-base font-bold text-black">
          Guardar en Fotos o compartir el video
        </button>
      ) : (
        <button onClick={record} disabled={recording} className="rounded-full border border-white/20 px-6 py-3 text-base font-bold disabled:opacity-60">
          {recording ? `Grabando video… ${Math.round(progress * 100)}%` : "Guardar como video"}
        </button>
      )}
      {recording ? <p className="text-center text-xs text-white/50">Se graba en tiempo real; no cierres esta pantalla.</p> : null}
      {hint ? <p className="text-center text-sm text-emerald-300">{hint}</p> : null}
      {error ? <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</p> : null}
    </section>
  );
}
