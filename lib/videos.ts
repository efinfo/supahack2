import { supabase, mediaUrl, type VideoRow } from "@/lib/supabase";
import type { PlayerVideo } from "@/components/Player";

export const toPlayer = (v: VideoRow): PlayerVideo => ({
  title: v.title,
  photos: v.photos.map((p) => ({ url: mediaUrl(p.path), caption: p.caption })),
  track: v.track,
  bpm: Number(v.bpm),
  beatOffset: Number(v.beat_offset),
  beatsPerPhoto: v.beats_per_photo,
  aspect: v.aspect ?? "4:5",
  audioUrl: v.audio_path ? mediaUrl(v.audio_path) : null,
});

export async function getVideo(id: string): Promise<VideoRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabase.from("videos").select("*").eq("id", id).maybeSingle();
  return (data as VideoRow | null) ?? null;
}

export async function getFeatured(): Promise<VideoRow | null> {
  const { data } = await supabase
    .from("videos")
    .select("*")
    .eq("featured", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as VideoRow | null) ?? null;
}

// Los fotovideos más recientes, para la biblioteca de la página de inicio.
export async function getRecientes(limit = 30): Promise<VideoRow[]> {
  const { data } = await supabase
    .from("videos")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as VideoRow[] | null) ?? [];
}
