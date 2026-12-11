"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export type Mio = { id: string; title: string; cover: string };
const KEY = "supahack:mios";

// Los fotovideos hechos en este dispositivo se recuerdan aquí, sin cuenta.
export function recordarVideo(v: Mio) {
  try {
    const list: Mio[] = JSON.parse(localStorage.getItem(KEY) || "[]");
    localStorage.setItem(KEY, JSON.stringify([v, ...list.filter((x) => x.id !== v.id)].slice(0, 30)));
  } catch {
    // sin almacenamiento local no pasa nada: la liga sigue funcionando
  }
}

export default function MisVideos() {
  const [list, setList] = useState<Mio[]>([]);
  useEffect(() => {
    try {
      setList(JSON.parse(localStorage.getItem(KEY) || "[]"));
    } catch {
      setList([]);
    }
  }, []);
  if (list.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">Hechos en este dispositivo</h2>
      <div className="grid grid-cols-3 gap-2">
        {list.map((v) => (
          <Link key={v.id} href={`/v/${v.id}`} className="relative aspect-square overflow-hidden rounded-xl bg-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={v.cover} alt={v.title} className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-1.5 pt-5 text-[11px] font-semibold leading-tight">
              {v.title}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
