// The only place that knows where lore files live (a private Supabase bucket). To move them, change this file.
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { Memory } from './klore';
import { supabase } from './supabase';

const BUCKET = 'lore';
const THUMB_WIDTH = 1200;
export const MAX_VIDEO_SECONDS = 15;
const MAX_BYTES = 50 * 1024 * 1024; // the bucket's limit
export const STORAGE_LIMIT = 500 * 1024 * 1024; // per group, enforced by the upload policy in migration 0017

export type PickedMedia = { kind: 'photo' | 'video'; uri: string; width: number; height: number; mimeType: string; bytes: number };

// The picker reports a video's length in milliseconds on phones but in seconds on web.
const SECOND = Platform.OS === 'web' ? 1 : 1000;

// Opens the photo library. Photos keep their original file (quality 1, no editing). Throws a readable error for files Klore can't take.
export async function pickMedia(limit: number): Promise<PickedMedia[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: limit, quality: 1 });
  if (result.canceled) return [];
  if (result.assets.length > limit) throw new Error(`Pick up to ${limit} at a time here.`); // browsers ignore selectionLimit
  return Promise.all(
    result.assets.map(async (a) => {
      const video = a.type === 'video';
      const name = a.fileName ?? 'That file';
      // Size 0 means the browser can't open it (a HEIC photo in Chrome, some video formats), so nobody could see it.
      if (!a.width) throw new Error(`${name} can't be opened here. Try a ${video ? 'MP4' : 'JPG or PNG'}.`);
      const bytes = a.fileSize ?? (await (await fetch(a.uri)).blob()).size;
      if (video && (a.duration ?? 0) > (MAX_VIDEO_SECONDS + 0.5) * SECOND) throw new Error(`${name} is too long. Videos can be up to ${MAX_VIDEO_SECONDS} seconds.`);
      if (bytes > MAX_BYTES) throw new Error(`${name} is over 50 MB.`);
      return { kind: video ? 'video' : 'photo', uri: a.uri, width: a.width, height: a.height, mimeType: a.mimeType ?? (video ? 'video/mp4' : 'image/jpeg'), bytes };
    }),
  );
}

async function put(path: string, uri: string, contentType: string) {
  const body = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType });
  if (error?.message.includes('row-level security')) throw new Error("This group's storage is full.");
  if (error) throw error;
}

// A frame from just after the start, as the video's picture in lists. Web only: phones show a plain play tile.
async function videoStill(uri: string): Promise<string | null> {
  if (Platform.OS !== 'web') return null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => (video.currentTime = Math.min(0.5, video.duration / 2));
    video.onseeked = () => resolve();
    video.onerror = () => reject(new Error("That video can't be opened here. Try an MP4."));
    video.src = uri;
    video.load();
  });
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, THUMB_WIDTH / video.videoWidth);
  canvas.width = video.videoWidth * scale;
  canvas.height = video.videoHeight * scale;
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

async function photoCopy(m: PickedMedia): Promise<string> {
  const image = ImageManipulator.manipulate(m.uri);
  if (m.width > THUMB_WIDTH) image.resize({ width: THUMB_WIDTH });
  return (await (await image.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
}

// Saves the original and a small copy (for videos, a still) for fast scrolling. Returns the columns a memory row needs.
export async function uploadMedia(groupId: string, userId: string, m: PickedMedia): Promise<Pick<Memory, 'kind' | 'path' | 'thumb_path' | 'width' | 'height' | 'bytes'>> {
  const base = `${groupId}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${base}.${m.mimeType.split('/')[1].replace('quicktime', 'mov')}`;
  const small = await (m.kind === 'photo' ? photoCopy(m) : videoStill(m.uri));
  const thumb_path = small && `${base}-small.jpg`;
  await put(path, m.uri, m.mimeType);
  if (small && thumb_path) await put(thumb_path, small, 'image/jpeg');
  return { kind: m.kind, path, thumb_path, width: m.width, height: m.height, bytes: m.bytes };
}

// Demo pictures ship with the web build (public/demo), so demo data needs no uploads.
const isDemo = (path: string) => path.startsWith('demo/');
const WEEK = 60 * 60 * 24 * 7;
const cache = new Map<string, Promise<string>>();

// Urls asked for in the same moment (a screen of photos) are signed in one request.
type Batch = { paths: string[]; urls: Promise<Map<string, string | null>> };
let batch: Batch | null = null;
async function sign(path: string): Promise<string> {
  if (!batch) {
    const paths: string[] = [];
    const urls = new Promise((r) => setTimeout(r)).then(async () => {
      batch = null;
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, WEEK);
      if (error) throw error;
      return new Map(data.map((d) => [d.path ?? '', d.signedUrl]));
    });
    batch = { paths, urls };
  }
  const { paths, urls }: Batch = batch;
  paths.push(path);
  const url = (await urls).get(path);
  if (!url) throw new Error('File not found');
  return url;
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

// Saves the original, full-quality file to the user's device.
export async function downloadMedia(path: string, name: string) {
  const url = await mediaUrl(path);
  if (Platform.OS !== 'web') return void Linking.openURL(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not download that file.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = `${name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'klore'}.${path.split('.').pop()}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
