import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';

const SIZE = 512;

// Picks a photo for an avatar or group icon and uploads it as a small square. Returns its public url, or null if cancelled.
// The crop happens here because browsers ignore the picker's own editing step.
export async function pickSquarePhoto(userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (result.canceled) return null;
  const { uri, width, height } = result.assets[0];
  const side = Math.min(width, height);
  const image = ImageManipulator.manipulate(uri)
    .crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side })
    .resize({ width: SIZE });
  const small = await (await image.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  // New path per upload so cached old photos don't linger.
  const path = `${userId}/${Date.now()}.jpg`;
  const body = await (await fetch(small.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType: 'image/jpeg' });
  if (error) throw error;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}
