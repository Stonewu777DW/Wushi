import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from '../lib/Avatar';
import { Card, Tap } from '../lib/Card';
import { Pager } from '../lib/Pager';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { BAD_CONTACT, parseContact, saveContact } from '../lib/account';
import { useActiveGroup } from '../lib/activeGroup';
import { BAD_BIRTHDAY, parseBirthday, showBirthday } from '../lib/birthday';
import { useSession } from '../lib/session';
import { pickSquarePhoto } from '../lib/squarePhoto';
import { supabase } from '../lib/supabase';
import type { Group, Profile } from '../lib/types';
import { colors, placeholder, ui } from '../lib/ui';
import { YahooFantasy } from '../lib/YahooFantasy';

type Status = { text: string; failed?: boolean } | null;
type GroupProfile = { nickname: string | null; avatar_url: string | null; bio: string | null };

// The main profile, then one for each group. What a group's leaves empty comes from the main one.
// ?group=<id> opens on that group's.
export default function ProfileScreen() {
  const userId = useSession().session!.user.id;
  const { groups, loading } = useActiveGroup();
  const { group } = useLocalSearchParams<{ group?: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('profiles').select('*').eq('id', userId).single<Profile>().then(({ data, error }) => (error ? setError(error.message) : setProfile(data)));
  }, [userId]);

  if (!profile || loading) {
    return <View style={ui.screen}>{error ? <Text style={ui.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />}</View>;
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Pager
        fill
        initial={group}
        pages={[
          { key: 'main', label: 'General', render: () => <Page><MainProfile profile={profile} onChange={setProfile} /></Page> },
          ...groups.map((g) => ({ key: g.id, label: g.name, render: () => <Page><InGroup group={g} main={profile} /></Page> })),
        ]}
      />
    </View>
  );
}

const Page = ({ children }: { children: ReactNode }) => (
  <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">{children}</ScrollView>
);

function MainProfile({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const [birthday, setBirthday] = useState(showBirthday(profile.birthday));
  const [contact, setContact] = useState<string | null>(null); // null until loaded
  const [status, setStatus] = useState<Status>(null);
  const fail = (e: { message: string }) => setStatus({ text: e.message, failed: true });

  useEffect(() => {
    supabase.from('recovery_contacts').select('contact').eq('user_id', profile.id).maybeSingle<{ contact: string }>()
      .then(({ data, error }) => (error ? fail(error) : setContact(data?.contact ?? '')));
  }, [profile.id]);

  const edit = (change: Partial<Profile>) => {
    onChange({ ...profile, ...change });
    setStatus(null);
  };

  async function save() {
    const day = birthday.trim() ? parseBirthday(birthday) : null;
    if (birthday.trim() && !day) return fail({ message: BAD_BIRTHDAY });
    const backup = contact?.trim() ? parseContact(contact) : null;
    if (contact?.trim() && !backup) return fail({ message: BAD_CONTACT });
    const [saved, contactError] = await Promise.all([
      supabase.from('profiles').update({ display_name: profile.display_name?.trim() || null, birthday: day, bio: profile.bio?.trim() || null }).eq('id', profile.id),
      contact !== null ? saveContact(profile.id, backup) : null,
    ]);
    const error = saved.error ?? contactError;
    if (error) return fail(error);
    setStatus({ text: 'Saved' });
  }

  return (
    <>
      <Photo
        url={profile.avatar_url}
        name={profile.display_name || profile.username}
        username={profile.username}
        onError={fail}
        save={async (avatar_url) => {
          const { error } = await supabase.from('profiles').update({ avatar_url }).eq('id', profile.id);
          if (error) throw error;
          edit({ avatar_url });
        }}
      />
      <Field label="Name" placeholder={profile.username} maxLength={40} value={profile.display_name ?? ''} onChangeText={(display_name) => edit({ display_name })} />
      <Field label="Birthday" placeholder="month/day" maxLength={5} value={birthday} onChangeText={(text) => { setBirthday(text); setStatus(null); }} />
      <Field label="Bio" placeholder="One line about you" multiline maxLength={160} value={profile.bio ?? ''} onChangeText={(bio) => edit({ bio })} />
      {contact !== null && (
        <Field label="Email or phone" accessibilityLabel="Email or phone, only you see it" placeholder="Only you see this" autoCapitalize="none" autoCorrect={false}
          autoComplete="email" maxLength={254} value={contact} onChangeText={(text) => { setContact(text); setStatus(null); }} />
      )}
      <SubmitButton label="Save" onPress={save} />
      <Outcome status={status} />

      <View style={styles.rest}><YahooFantasy userId={profile.id} /></View>
      <Card href="/recovery" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="key-variant" size={22} color={colors.accent} />
        <Text style={{ flex: 1, fontWeight: '700' }}>Change secret question</Text>
        <Icon name="chevron-right" size={18} color={colors.muted} />
      </Card>
      <SubmitButton variant="outline" label="Sign out" onPress={() => supabase.auth.signOut()} />
    </>
  );
}

function InGroup({ group, main }: { group: Group; main: Profile }) {
  const [mine, setMine] = useState<GroupProfile | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const fail = (e: { message: string }) => setStatus({ text: e.message, failed: true });

  useEffect(() => {
    supabase.from('group_members').select('nickname, avatar_url, bio').eq('group_id', group.id).eq('user_id', main.id).single<GroupProfile>()
      .then(({ data, error }) => (error ? fail(error) : setMine(data)));
  }, [group.id, main.id]);

  if (!mine) return status ? <Outcome status={status} /> : <ActivityIndicator color={colors.accent} />;

  const update = (change: Partial<GroupProfile>) => supabase.from('group_members').update(change).eq('group_id', group.id).eq('user_id', main.id);
  const edit = (change: Partial<GroupProfile>) => {
    setMine({ ...mine, ...change });
    setStatus(null);
  };
  async function savePhoto(avatar_url: string | null) {
    const { error } = await update({ avatar_url });
    if (error) throw error;
    edit({ avatar_url });
  }
  async function save() {
    const { error } = await update({ nickname: mine!.nickname?.trim() || null, bio: mine!.bio?.trim() || null });
    if (error) return fail(error);
    setStatus({ text: 'Saved' });
  }

  return (
    <>
      <Photo
        url={mine.avatar_url ?? main.avatar_url}
        name={mine.nickname || main.display_name || main.username}
        username={main.username}
        onError={fail}
        save={savePhoto}
      />
      {mine.avatar_url && (
        <Tap onPress={() => void savePhoto(null).catch(fail)} style={{ alignItems: 'center' }}><Text style={ui.link}>Use general photo</Text></Tap>
      )}
      <Field label="Name" placeholder={main.display_name || main.username} maxLength={24} value={mine.nickname ?? ''} onChangeText={(nickname) => edit({ nickname })} />
      <Field label="Bio" placeholder={main.bio || 'One line about you'} multiline maxLength={160} value={mine.bio ?? ''} onChangeText={(bio) => edit({ bio })} />
      <SubmitButton label="Save" onPress={save} />
      <Outcome status={status} />
    </>
  );
}

// The photo saves right away; the words wait for Save.
function Photo({ url, name, username, save, onError }: { url: string | null; name: string; username: string; save: (url: string) => Promise<void>; onError: (e: Error) => void }) {
  const userId = useSession().session!.user.id;
  async function pick() {
    try {
      const picked = await pickSquarePhoto(userId);
      if (picked) await save(picked);
    } catch (e) {
      onError(e as Error);
    }
  }
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
      <Tap onPress={pick} label="Change photo">
        <Avatar url={url} name={name} size={104} ring={colors.accent} />
        <View style={styles.camera}><Icon name="camera" size={16} color={colors.onAccent} /></View>
      </Tap>
      <Text style={ui.muted}>@{username}</Text>
    </View>
  );
}

function Field({ label, multiline, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '700' }}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={placeholder} multiline={multiline} {...input} style={[ui.input, multiline && { minHeight: 80 }]} />
    </View>
  );
}

const Outcome = ({ status }: { status: Status }) =>
  status && <Text style={[status.failed ? ui.error : ui.muted, { textAlign: 'center' }]}>{status.text}</Text>;

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48, gap: 20 },
  camera: { position: 'absolute', right: 2, bottom: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  rest: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 20 },
});
