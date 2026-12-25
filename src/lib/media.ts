// The only place that knows where lore files live (a private Supabase bucket). To move them, change this file.
import { useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { Memory } from './klore';
import { supabase } from './supabase';

const BUCKET = 'lore';
const THUMB_WIDTH = 1200;
export const MAX_VIDEO_SECONDS = 15;
const MAX_BYTES = 50 * 1024 * 1024; // the bucket's limit

export type PickedMedia = { kind: 'photo' | 'video'; uri: string; width: number; height: number; mimeType: string; bytes: number };

// Opens the photo library. Photos keep their original file (quality 1, no editing). Throws a readable error for files Klore can't take.
export async function pickMedia(limit: number): Promise<PickedMedia[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: limit, quality: 1 });
  if (result.canceled) return [];
  return Promise.all(
    result.assets.slice(0, limit).map(async (a) => {
      const video = a.type === 'video';
      const bytes = a.fileSize ?? (await (await fetch(a.uri)).blob()).size;
      if (video && (a.duration ?? 0) > (MAX_VIDEO_SECONDS + 0.5) * 1000) throw new Error(`Videos can be up to ${MAX_VIDEO_SECONDS} seconds.`);
      if (bytes > MAX_BYTES) throw new Error('That file is over 50 MB.');
      return { kind: video ? 'video' : 'photo', uri: a.uri, width: a.width, height: a.height, mimeType: a.mimeType ?? (video ? 'video/mp4' : 'image/jpeg'), bytes };
    }),
  );
}

async function put(path: string, uri: string, contentType: string) {
  const body = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType });
  if (error) throw error;
}

// Saves the original and, for photos, a small copy for fast scrolling. Returns the columns a memory row needs.
export async function uploadMedia(groupId: string, userId: string, m: PickedMedia): Promise<Pick<Memory, 'kind' | 'path' | 'thumb_path' | 'width' | 'height' | 'bytes'>> {
  const base = `${groupId}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${base}.${m.mimeType.split('/')[1].replace('quicktime', 'mov')}`;
  await put(path, m.uri, m.mimeType);
  let thumb_path: string | null = null;
  if (m.kind === 'photo') {
    const image = ImageManipulator.manipulate(m.uri);
    if (m.width > THUMB_WIDTH) image.resize({ width: THUMB_WIDTH });
    const small = await (await image.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    thumb_path = `${base}-small.jpg`;
    await put(thumb_path, small.uri, 'image/jpeg');
  }
  return { kind: m.kind, path, thumb_path, width: m.width, height: m.height, bytes: m.bytes };
}

// Demo pictures ship with the web build (public/demo), so demo data needs no uploads.
const isDemo = (path: string) => path.startsWith('demo/');
const DAY = 60 * 60 * 24;
const cache = new Map<string, Promise<string>>();

async function sign(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, DAY);
  if (error) throw error;
  return data.signedUrl;
}

export function mediaUrl(path: string): Promise<string> {
  if (isDemo(path)) return Promise.resolve(`/${path}`);
  let url = cache.get(path);
  if (!url) {
    url = sign(path);
    cache.set(path, url);
    url.catch(() => cache.delete(path));
  }
  return url;
}

// The url for a file, or null while it loads. Pass thumb_path ?? path for lists, path for full quality.
export function useMediaUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (path) mediaUrl(path).then((u) => live && setUrl(u), () => {});
    return () => {
      live = false;
    };
  }, [path]);
  return url;
}

// Removes a deleted memory's files.
export const deleteMedia = (m: Pick<Memory, 'path' | 'thumb_path'>) =>
  supabase.storage.from(BUCKET).remove([m.path, m.thumb_path].filter((p): p is string => !!p && !isDemo(p)));
