import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Player from "@/components/Player";
import ShareButton from "@/components/ShareButton";
import ClaudeChat from "@/components/ClaudeChat";
import ExportButton from "@/components/ExportButton";
import { mediaUrl } from "@/lib/supabase";
import { getVideo, toPlayer } from "@/lib/videos";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) return { title: "Fotovideo no encontrado" };
  const description = "Un fotovideo que baila con la canción. Hecho en supahack.";
  const image = mediaUrl(video.photos[0].path);
  return {
    title: video.title,
    description,
    openGraph: { title: video.title, description, images: [image], type: "video.other" },
    twitter: { card: "summary_large_image", title: video.title, description, images: [image] },
  };
}

export default async function VideoPage({ params }: Props) {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) notFound();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6">
      <Link href="/" className="text-sm text-white/60">← supahack</Link>
      {/* En pantallas anchas: video a la izquierda, acciones y Claude a la derecha. */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:items-start">
        <div className="flex flex-col gap-2">
          <Player key={video.id} video={toPlayer(video)} />
          {/* Acciones discretas junto al video, no como botones principales. */}
          <div className="grid grid-cols-2 items-start gap-2">
            <ShareButton title={video.title} />
            <ExportButton key={`x-${video.id}`} video={toPlayer(video)} />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <ClaudeChat key={`c-${video.id}`} video={video} />
          <Link href="/crear" className="rounded-full border border-white/20 px-6 py-3 text-center text-base font-bold">
            Hacer el mío
          </Link>
        </div>
      </div>
    </main>
  );
}
