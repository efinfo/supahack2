// Música generada en el navegador con Web Audio: sin archivos, sin derechos
// de autor y con tempo exacto, para que las fotos caigan justo en el beat.

// Las pistas con "audio" son grabaciones guardadas en Storage; "offset" es el segundo del primer pulso.
export type Track = { id: string; name: string; emoji: string; bpm: number; audio?: string; offset?: number };

export const TRACKS: Track[] = [
  { id: "cumbia", name: "Cumbia", emoji: "🪇", bpm: 96 },
  { id: "fiesta", name: "Fiesta", emoji: "🪩", bpm: 124 },
  { id: "tranqui", name: "Tranqui", emoji: "🌙", bpm: 84 },
  { id: "tevas", name: "Te Vas", emoji: "💃", bpm: 96, audio: "musica/tevas.mp3", offset: 0.551 },
  { id: "happier", name: "Happier", emoji: "☀️", bpm: 128, audio: "musica/happier.mp3", offset: 0.075 },
  { id: "movingup", name: "Moving Up", emoji: "🚀", bpm: 110, audio: "musica/movingup.mp3", offset: 0.122 },
];

export const trackById = (id: string) =>
  TRACKS.find((t) => t.id === id) ?? TRACKS[0];

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

type Chord = { root: number; notes: number[] };

const CHORDS: Record<string, Chord[]> = {
  cumbia: [
    { root: 45, notes: [57, 60, 64] },
    { root: 43, notes: [55, 59, 62] },
    { root: 41, notes: [53, 57, 60] },
    { root: 40, notes: [52, 56, 59] },
  ],
  fiesta: [
    { root: 45, notes: [57, 60, 64] },
    { root: 41, notes: [53, 57, 60] },
    { root: 36, notes: [55, 60, 64] },
    { root: 43, notes: [55, 59, 62] },
  ],
  tranqui: [
    { root: 41, notes: [53, 57, 60, 64] },
    { root: 40, notes: [52, 55, 59, 62] },
    { root: 38, notes: [50, 53, 57, 60] },
    { root: 36, notes: [48, 52, 55, 59] },
  ],
};

function tone(
  ctx: AudioContext,
  out: AudioNode,
  t: number,
  freq: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  cutoff?: number,
  attack = 0.01,
) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cutoff;
    o.connect(f);
    f.connect(g);
  } else {
    o.connect(g);
  }
  g.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function kick(ctx: AudioContext, out: AudioNode, t: number, vol = 1) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + 0.3);
}

function noiseHit(
  ctx: AudioContext,
  out: AudioNode,
  buf: AudioBuffer,
  t: number,
  dur: number,
  vol: number,
  highpass: number,
) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = highpass;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f);
  f.connect(g);
  g.connect(out);
  s.start(t);
  s.stop(t + dur + 0.02);
}

function makeNoise(ctx: AudioContext) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

// Arranca la pista en `startAt` (tiempo del AudioContext). El beat n cae
// exactamente en startAt + n * 60 / bpm. Devuelve una función para detenerla.
// "out" permite mandar la música a una grabación en vez de a las bocinas.
export function startSynth(ctx: AudioContext, trackId: string, startAt: number, out?: AudioNode) {
  const track = trackById(trackId);
  const chords = CHORDS[track.id];
  const stepDur = 60 / track.bpm / 4; // semicorcheas
  const master = ctx.createGain();
  master.gain.value = 0.55;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(out ?? ctx.destination);
  const noise = makeNoise(ctx);
  let step = 0;

  const playStep = (n: number, t: number) => {
    const s = n % 16;
    const chord = chords[Math.floor(n / 16) % chords.length];

    if (track.id === "cumbia") {
      if (s === 0 || s === 8) kick(ctx, master, t, 0.9);
      if (s === 4 || s === 12) noiseHit(ctx, master, noise, t, 0.09, 0.25, 1800);
      // güiro: largo-corto-corto en cada tiempo
      if (s % 4 !== 1) noiseHit(ctx, master, noise, t, s % 4 === 0 ? 0.09 : 0.04, 0.16, 5000);
      if (s === 0) tone(ctx, master, t, hz(chord.root), stepDur * 6, "triangle", 0.7, 500);
      if (s === 8) tone(ctx, master, t, hz(chord.root + 7), stepDur * 3, "triangle", 0.6, 500);
      if (s === 12) tone(ctx, master, t, hz(chord.root + 12), stepDur * 3, "triangle", 0.55, 500);
      if (s % 4 === 2) {
        for (const m of chord.notes) tone(ctx, master, t, hz(m + 12), stepDur * 1.6, "square", 0.07, 2200);
      }
    } else if (track.id === "fiesta") {
      if (s % 4 === 0) kick(ctx, master, t, 1);
      if (s === 4 || s === 12) noiseHit(ctx, master, noise, t, 0.13, 0.3, 1500);
      if (s % 4 === 2) noiseHit(ctx, master, noise, t, 0.05, 0.2, 7000);
      if (s % 4 === 2) tone(ctx, master, t, hz(chord.root), stepDur * 1.8, "sawtooth", 0.4, 420);
      if (s % 2 === 0) {
        const m = chord.notes[(s / 2) % chord.notes.length] + (s % 8 === 6 ? 24 : 12);
        tone(ctx, master, t, hz(m), stepDur * 1.5, "square", 0.08, 2600);
      }
    } else {
      if (s === 0 || s === 10) kick(ctx, master, t, 0.75);
      if (s === 4 || s === 12) noiseHit(ctx, master, noise, t, 0.16, 0.18, 1200);
      if (s % 2 === 0) noiseHit(ctx, master, noise, t, 0.03, 0.07, 8000);
      if (s === 0) {
        tone(ctx, master, t, hz(chord.root), stepDur * 14, "sine", 0.55);
        for (const m of chord.notes) {
          tone(ctx, master, t, hz(m), stepDur * 15, "triangle", 0.09, 1400, 0.25);
        }
      }
      if (s === 6 || s === 14) {
        const m = chord.notes[s === 6 ? 2 : 3] + 12;
        tone(ctx, master, t, hz(m), stepDur * 4, "sine", 0.12);
      }
    }
  };

  const schedule = () => {
    while (startAt + step * stepDur < ctx.currentTime + 0.25) {
      playStep(step, startAt + step * stepDur);
      step++;
    }
  };
  schedule();
  const timer = setInterval(schedule, 50);

  return () => {
    clearInterval(timer);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    setTimeout(() => master.disconnect(), 500);
  };
}
