import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from '../lib/Text';
import * as ImagePicker from 'expo-image-picker';
import { Avatar } from '../lib/Avatar';
import { Tap } from '../lib/Card';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { colors, placeholder, ui } from '../lib/ui';
import { RecoveryRow } from '../lib/Recovery';
import { YahooFantasy } from '../lib/YahooFantasy';

const styles = StyleSheet.create({
  // A glow behind the photo: the one spot of colour on an otherwise plain form.
  header: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 20,
    borderRadius: 22,
    backgroundImage: `radial-gradient(closest-side at 50% 42%, ${colors.accentDim} 0%, rgba(0, 0, 0, 0) 100%)`,
  },
  camera: { position: 'absolute', right: 2, bottom: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
});

export default function ProfileScreen() {
  const { session } = useSession();
  const userId = session!.user.id;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from('profiles').select('*').eq('id', userId).single<Profile>().then(({ data }) => setProfile(data));
  }, [userId]);

  async function pickAvatar() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
    if (result.canceled) return;
    const asset = result.assets[0];
    const contentType = asset.mimeType ?? 'image/jpeg';
    // New path per upload so cached old avatars don't linger.
    const path = `${userId}/${Date.now()}.${contentType.split('/')[1]}`;
    const body = await (await fetch(asset.uri)).arrayBuffer();
    const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType });
    if (error) return setStatus(error.message);
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    setProfile((p) => p && { ...p, avatar_url: data.publicUrl });
  }

  async function save() {
    if (!profile) return;
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: profile.display_name?.trim() || null, bio: profile.bio?.trim() || null, avatar_url: profile.avatar_url })
      .eq('id', userId);
    setSaving(false);
    setStatus(error ? error.message : 'Saved');
  }

  if (!profile) return null;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={styles.header}>
        <Tap onPress={pickAvatar} label="Change photo">
          <Avatar url={profile.avatar_url} name={profile.display_name ?? profile.username} size={104} ring={colors.accent} />
          <View style={styles.camera}><Icon name="camera" size={16} color={colors.onAccent} /></View>
        </Tap>
        <Text style={ui.title}>{profile.display_name || profile.username}</Text>
        <Text style={ui.muted}>@{profile.username}</Text>
      </View>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Display name" value={profile.display_name ?? ''}
        onChangeText={(display_name) => setProfile({ ...profile, display_name })} maxLength={40} />
      <TextInput style={[ui.input, { minHeight: 80 }]} placeholderTextColor={placeholder} placeholder="Bio" multiline value={profile.bio ?? ''}
        onChangeText={(bio) => setProfile({ ...profile, bio })} maxLength={160} />
      <Tap style={[ui.button, saving && { opacity: 0.4 }]} disabled={saving} onPress={save}>
        <Text style={ui.buttonText}>Save</Text>
      </Tap>
      {status && <Text style={ui.muted}>{status}</Text>}
      <Tap href="/groups" style={ui.buttonOutline}>
        <Text style={ui.buttonOutlineText}>Your groups</Text>
      </Tap>
      <YahooFantasy userId={userId} />
      <RecoveryRow />
      <Pressable onPress={() => supabase.auth.signOut()}>
        <Text style={ui.muted}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}
