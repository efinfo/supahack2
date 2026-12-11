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
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-6">
      <Link href="/" className="text-sm text-white/60">← supahack</Link>
      <Player key={video.id} video={toPlayer(video)} />
      <ShareButton title={video.title} />
      <ExportButton key={`x-${video.id}`} video={toPlayer(video)} />
      <ClaudeChat key={video.id} video={video} />
      <Link href="/crear" className="rounded-full border border-white/20 px-6 py-3 text-center text-base font-bold">
        Hacer el mío
      </Link>
    </main>
  );
}
