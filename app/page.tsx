import Link from "next/link";
import Player from "@/components/Player";
import MisVideos from "@/components/MisVideos";
import { getFeatured, getRecientes, toPlayer } from "@/lib/videos";
import { mediaUrl } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [featured, recientes] = await Promise.all([getFeatured(), getRecientes()]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-bold uppercase tracking-widest text-emerald-400">supahack</p>
        <h1 className="text-4xl font-black leading-[1.05]">
          Tus fotos bailan con la canción.
        </h1>
        <p className="text-base text-white/70">
          Elige fotos, elige música y comparte la liga. Tres toques.
        </p>
      </header>

      <Link href="/crear" className="rounded-full bg-emerald-400 px-6 py-4 text-center text-lg font-extrabold text-black">
        Hacer mi fotovideo
      </Link>

      <Link href="/como" className="rounded-full border border-white/20 px-6 py-3 text-center text-base font-bold">
        ▶ Cómo se usa (45 segundos)
      </Link>

      <MisVideos />

      {recientes.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">Biblioteca de fotovideos</h2>
          <div className="grid grid-cols-3 gap-2">
            {recientes.map((v) => (
              <Link key={v.id} href={`/v/${v.id}`} className="relative aspect-square overflow-hidden rounded-xl bg-white/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(v.photos[0].path)} alt={v.title} loading="lazy" className="h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-1.5 pt-5 text-[11px] font-semibold leading-tight">
                  {v.title}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {featured ? <Player video={toPlayer(featured)} /> : null}

      <footer className="mt-auto pt-4 text-center text-xs text-white/40">
        Hecho en el Supabase × Claude Builder Day CDMX · Supabase guarda tus fotos, Claude las entiende.
      </footer>
    </main>
  );
}
