"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

// Manual de usuario en láminas, con narración de unos 45 segundos.
const LAMINAS = [
  { emoji: "📸", titulo: "supahack", texto: "Tus fotos bailan con la canción.", voz: "Esto es supahack. Convierte tus fotos en un fotovideo con música, listo para compartir.", seg: 6 },
  { emoji: "1️⃣", titulo: "Elige tus fotos", texto: "Hasta 15. La número 1 es la portada; acomódalas con ◀ ▶.", voz: "Paso uno. Elige hasta quince fotos. La primera es la portada, y las acomodas con las flechas.", seg: 7 },
  { emoji: "2️⃣", titulo: "Elige la música", texto: "Seis pistas incluidas, o sube tu propia canción.", voz: "Paso dos. Elige una de las seis pistas incluidas, o sube tu propia canción.", seg: 6 },
  { emoji: "3️⃣", titulo: "Ritmo y formato", texto: "3, 6 o 9 segundos por foto. 4:5, 1:1, 16:9 o 9:16.", voz: "Paso tres. Decide cuánto dura cada foto y el formato: vertical, cuadrado u horizontal.", seg: 7 },
  { emoji: "✳️", titulo: "Claude ve tus fotos", texto: "Les pone título y pie de foto. Cuéntale de qué son.", voz: "Claude mira tus fotos, les pone título y describe cada una. Si le cuentas de qué son, lo hace mejor.", seg: 7 },
  { emoji: "💬", titulo: "Pídele cambios", texto: "«Ponle música de fiesta», «hazlo horizontal»…", voz: "¿Quieres cambiar algo? Pídeselo a Claude con tus palabras y te arma una versión nueva.", seg: 6 },
  { emoji: "🔗", titulo: "Comparte o guarda", texto: "Manda la liga, o guarda el video en tus Fotos.", voz: "Al final, comparte la liga, que abre sin cuenta, o guarda el video en tus fotos. Así de fácil.", seg: 6 },
];
const TOTAL = LAMINAS.reduce((a, l) => a + l.seg, 0);

export default function Como() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hablar = (texto: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-MX";
    u.rate = 1.08;
    const voz = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("es"));
    if (voz) u.voice = voz;
    window.speechSynthesis.speak(u);
  };

  const parar = () => {
    if (timer.current) clearTimeout(timer.current);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setPlaying(false);
  };

  // Cada lámina se narra y avanza sola al terminar su tiempo.
  useEffect(() => {
    if (!playing) return;
    hablar(LAMINAS[i].voz);
    timer.current = setTimeout(() => {
      if (i < LAMINAS.length - 1) setI(i + 1);
      else setPlaying(false);
    }, LAMINAS[i].seg * 1000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, i]);

  useEffect(() => () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const l = LAMINAS[i];
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-6">
      <Link href="/" className="text-sm text-white/60">← supahack</Link>
      <h1 className="text-2xl font-black">Cómo se usa, en {TOTAL} segundos</h1>

      <section className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-3xl border border-white/10 bg-gradient-to-br from-emerald-500/25 to-black p-6 text-center">
        <span className="text-6xl">{l.emoji}</span>
        <h2 className="text-3xl font-black leading-tight">{l.titulo}</h2>
        <p className="max-w-md text-lg text-white/80">{l.texto}</p>
      </section>

      <div className="flex gap-1.5">
        {LAMINAS.map((x, k) => (
          <button
            key={x.titulo}
            onClick={() => { parar(); setI(k); }}
            aria-label={`Lámina ${k + 1}: ${x.titulo}`}
            className={`h-2 flex-1 rounded-full ${k === i ? "bg-emerald-400" : k < i ? "bg-emerald-400/40" : "bg-white/15"}`}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => { parar(); setI(Math.max(0, i - 1)); }} disabled={i === 0} className="rounded-full border border-white/20 py-3 font-bold disabled:opacity-30">◀ Anterior</button>
        <button
          onClick={() => {
            if (playing) parar();
            else {
              if (i === LAMINAS.length - 1) setI(0);
              setPlaying(true);
            }
          }}
          className="rounded-full bg-emerald-400 py-3 font-extrabold text-black"
        >
          {playing ? "⏸ Pausar" : "▶ Narrar"}
        </button>
        <button onClick={() => { parar(); setI(Math.min(LAMINAS.length - 1, i + 1)); }} disabled={i === LAMINAS.length - 1} className="rounded-full border border-white/20 py-3 font-bold disabled:opacity-30">Siguiente ▶</button>
      </div>

      <ol className="flex flex-col gap-2 text-sm text-white/70">
        {LAMINAS.slice(1).map((x) => (
          <li key={x.titulo}><span className="font-bold text-white">{x.titulo}.</span> {x.texto}</li>
        ))}
      </ol>

      <Link href="/crear" className="rounded-full bg-white px-6 py-4 text-center text-lg font-extrabold text-black">
        Hacer mi fotovideo
      </Link>
    </main>
  );
}
