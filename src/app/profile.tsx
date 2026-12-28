import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from '../lib/Avatar';
import { Card, Tap } from '../lib/Card';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { useSession } from '../lib/session';
import { pickSquarePhoto } from '../lib/squarePhoto';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { colors, placeholder, ui } from '../lib/ui';
import { BAD_CONTACT, parseContact, saveContact } from '../lib/account';
import { YahooFantasy } from '../lib/YahooFantasy';

export default function ProfileScreen() {
  const userId = useSession().session!.user.id;
  const { group } = useActiveGroup();
  const groupId = group?.id;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [nickname, setNickname] = useState<string | null>(null); // null until loaded, or without a group
  const [contact, setContact] = useState<string | null>(null); // null until loaded
  const [status, setStatus] = useState<{ text: string; failed?: boolean } | null>(null);
  const fail = (e: { message: string }) => setStatus({ text: e.message, failed: true });

  useEffect(() => {
    supabase.from('profiles').select('*').eq('id', userId).single<Profile>().then(({ data, error }) => (error ? fail(error) : setProfile(data)));
    supabase.from('recovery_contacts').select('contact').eq('user_id', userId).maybeSingle<{ contact: string }>()
      .then(({ data, error }) => (error ? fail(error) : setContact(data?.contact ?? '')));
  }, [userId]);

  useEffect(() => {
    if (!groupId) return;
    supabase.from('group_members').select('nickname').eq('group_id', groupId).eq('user_id', userId).single<{ nickname: string | null }>()
      .then(({ data, error }) => (error ? fail(error) : setNickname(data.nickname ?? '')));
  }, [groupId, userId]);

  if (!profile) {
    return <View style={ui.screen}>{status ? <Text style={ui.error}>{status.text}</Text> : <ActivityIndicator color={colors.accent} />}</View>;
  }

  const edit = (change: Partial<Profile>) => {
    setProfile({ ...profile, ...change });
    setStatus(null);
  };

  // The photo saves right away; the words wait for Save.
  async function pickAvatar() {
    setStatus(null);
    try {
      const avatar_url = await pickSquarePhoto(userId);
      if (!avatar_url) return;
      const { error } = await supabase.from('profiles').update({ avatar_url }).eq('id', userId);
      if (error) throw error;
      setProfile((p) => p && { ...p, avatar_url });
    } catch (e) {
      fail(e as Error);
    }
  }

  async function save(p: Profile) {
    const backup = contact?.trim() ? parseContact(contact) : null;
    if (contact?.trim() && !backup) return fail({ message: BAD_CONTACT });
    const [saved, named, contactError] = await Promise.all([
      supabase.from('profiles').update({ display_name: p.display_name?.trim() || null, bio: p.bio?.trim() || null }).eq('id', userId),
      groupId && nickname !== null
        ? supabase.from('group_members').update({ nickname: nickname.trim() || null }).eq('group_id', groupId).eq('user_id', userId)
        : null,
      contact !== null ? saveContact(userId, backup) : null,
    ]);
    const error = saved.error ?? named?.error ?? contactError;
    if (error) return fail(error);
    setStatus({ text: 'Saved' });
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 20 }} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
        <Tap onPress={pickAvatar} label="Change photo">
          <Avatar url={profile.avatar_url} name={profile.display_name || profile.username} size={104} ring={colors.accent} />
          <View style={styles.camera}><Icon name="camera" size={16} color={colors.onAccent} /></View>
        </Tap>
        <Text style={ui.muted}>@{profile.username}</Text>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Name</Text>
        <TextInput style={ui.input} accessibilityLabel="Name" placeholderTextColor={placeholder} placeholder={profile.username} maxLength={40}
          value={profile.display_name ?? ''} onChangeText={(display_name) => edit({ display_name })} />
      </View>
      {group && nickname !== null && (
        <View style={styles.field}>
          <Text style={styles.label}>Nickname in {group.name}</Text>
          <TextInput style={ui.input} accessibilityLabel="Nickname" placeholderTextColor={placeholder} placeholder="What this group calls you" maxLength={24}
            value={nickname} onChangeText={(text) => { setNickname(text); setStatus(null); }} />
        </View>
      )}
      <View style={styles.field}>
        <Text style={styles.label}>Bio</Text>
        <TextInput style={[ui.input, { minHeight: 80 }]} accessibilityLabel="Bio" placeholderTextColor={placeholder} placeholder="One line about you" multiline maxLength={160}
          value={profile.bio ?? ''} onChangeText={(bio) => edit({ bio })} />
      </View>
      {contact !== null && (
        <View style={styles.field}>
          <Text style={styles.label}>Email or phone</Text>
          <TextInput style={ui.input} accessibilityLabel="Email or phone, only you see it" placeholderTextColor={placeholder} placeholder="Only you see this" autoCapitalize="none"
            autoCorrect={false} autoComplete="email" maxLength={254} value={contact} onChangeText={(text) => { setContact(text); setStatus(null); }} />
        </View>
      )}
      <SubmitButton label="Save" onPress={() => save(profile)} />
      {status && <Text style={[status.failed ? ui.error : ui.muted, { textAlign: 'center' }]}>{status.text}</Text>}

      <View style={styles.rest}><YahooFantasy userId={userId} /></View>
      <Card href="/recovery" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="key-variant" size={22} color={colors.accent} />
        <Text style={{ flex: 1, fontWeight: '700' }}>Change secret question</Text>
        <Icon name="chevron-right" size={18} color={colors.muted} />
      </Card>
      <SubmitButton variant="outline" label="Sign out" onPress={() => supabase.auth.signOut()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  camera: { position: 'absolute', right: 2, bottom: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 8 },
  label: { fontWeight: '700' },
  rest: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 20 },
});
