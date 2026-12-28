import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from '../lib/Avatar';
import { Tap } from '../lib/Card';
import { SetupSteps } from '../lib/SetupSteps';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { finishSetup } from '../lib/account';
import { BAD_BIRTHDAY, parseBirthday } from '../lib/birthday';
import { useSession } from '../lib/session';
import { pickSquarePhoto } from '../lib/squarePhoto';
import { supabase } from '../lib/supabase';
import { colors, placeholder, ui } from '../lib/ui';

// Step 3 of a new account. You fill in the card itself, so what you see is what friends get.
export default function CreateProfileScreen() {
  const user = useSession().session!.user;
  const username: string = user.user_metadata.username;
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [bio, setBio] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    setUploading(true);
    try {
      setPhoto((await pickSquarePhoto(user.id)) ?? photo);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    const day = birthday.trim() ? parseBirthday(birthday) : null;
    if (birthday.trim() && !day) return setError(BAD_BIRTHDAY);
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() || null, birthday: day, bio: bio.trim() || null, avatar_url: photo }).eq('id', user.id);
    if (error) return setError(error.message);
    await finishSetup();
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 24 }} keyboardShouldPersistTaps="handled">
      <SetupSteps step={3} />
      <Text accessibilityRole="header" style={ui.title}>Make your profile</Text>

      <View style={[ui.card, styles.card]}>
        <Tap onPress={pick} disabled={uploading} label={photo ? 'Change photo' : 'Add a photo'}>
          {photo || name.trim() ? <Avatar url={photo} name={name.trim() || username} size={128} ring={colors.accentLine} /> : (
            <View style={styles.empty}><Icon name="account" size={64} color={colors.edge} /></View>
          )}
          <View style={styles.camera}>
            {uploading ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Icon name={photo ? 'pencil' : 'camera-plus'} size={20} color={colors.onAccent} />}
          </View>
        </Tap>
        <TextInput style={[styles.field, styles.name]} accessibilityLabel="Your name" placeholderTextColor={placeholder} placeholder="Your name"
          autoComplete="name" maxLength={40} value={name} onChangeText={setName} />
        <Text style={ui.muted}>@{username}</Text>
        <TextInput style={styles.field} accessibilityLabel="Birthday, month/day" placeholderTextColor={placeholder} placeholder="Birthday, month/day"
          maxLength={5} value={birthday} onChangeText={setBirthday} />
        <TextInput style={styles.field} accessibilityLabel="Bio" placeholderTextColor={placeholder} placeholder="One line about you"
          maxLength={160} value={bio} onChangeText={setBio} />
      </View>

      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Done" disabled={uploading} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: 12, paddingVertical: 28 },
  empty: { width: 128, height: 128, borderRadius: 64, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.accentLine, alignItems: 'center', justifyContent: 'center' },
  camera: { position: 'absolute', right: 0, bottom: 0, width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  field: { alignSelf: 'stretch', color: colors.text, fontSize: 16, textAlign: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border },
  name: { fontSize: 24, fontWeight: '800', marginTop: 4 },
});
