import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const supabase = createClient(url, key, {
  auth: { persistSession: false },
});

// Liga pública de un archivo del bucket "media".
export const mediaUrl = (path: string) =>
  `${url}/storage/v1/object/public/media/${path}`;

export type Photo = { path: string; caption?: string };

export type VideoRow = {
  id: string;
  title: string;
  photos: Photo[];
  track: string;
  audio_path: string | null;
  bpm: number;
  beat_offset: number;
  beats_per_photo: number;
  aspect: string;
  featured: boolean;
  created_at: string;
};
