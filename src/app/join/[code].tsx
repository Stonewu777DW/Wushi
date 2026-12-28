import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { AvatarStack } from '../../lib/Avatar';
import { Tap } from '../../lib/Card';
import { GroupIcon } from '../../lib/GroupIcon';
import { LoreHeader, LoreStop } from '../../lib/LoreHeader';
import { SubmitButton } from '../../lib/SubmitButton';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { fetchInvite, savePendingInvite } from '../../lib/invite';
import { formatDate } from '../../lib/klore';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { ACCENTS, DEFAULT_THEME } from '../../lib/theme';
import type { Group, InvitePreview } from '../../lib/types';
import { colors, ui } from '../../lib/ui';

// An invite link: /join/CODE. Shows the group in its own color before anyone joins, signed in or not.
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session } = useSession();
  const [invite, setInvite] = useState<InvitePreview | null>(); // null: no such invite, or expired
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setInvite(await fetchInvite(code));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [code]);
  useEffect(() => void load(), [load]);

  if (invite === undefined) {
    return (
      <View style={[ui.screen, { justifyContent: 'center' }]}>
        {error ? <><Text style={ui.error}>{error}</Text><SubmitButton label="Try again" onPress={load} /></> : <ActivityIndicator color={colors.accent} />}
      </View>
    );
  }

  if (!invite) {
    return (
      <View style={ui.screen}>
        <LoreHeader title="This invite doesn't work"><Text style={ui.muted}>Links work for 7 days. Ask your friend for a new one.</Text></LoreHeader>
        <Tap style={ui.buttonOutline} onPress={() => router.replace(session ? '/' : '/start')}>
          <Text style={ui.buttonOutlineText}>Go to Klore</Text>
        </Tap>
      </View>
    );
  }

  const accent = ACCENTS[invite.theme.accent ?? DEFAULT_THEME.accent];
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View>
        <LoreHeader title={invite.name} line={accent}>
          <Text style={{ color: colors.muted, fontSize: 17 }}>{invite.joined ? "You're already in this group." : 'You show up in the lore today.'}</Text>
          <View style={{ marginTop: 14 }}><GroupIcon group={invite} size={104} /></View>
          <View style={{ marginTop: 14, gap: 8 }}>
            <AvatarStack people={invite.faces} size={40} />
            <Text>{whoIsIn(invite)}</Text>
          </View>
        </LoreHeader>
        <LoreStop top={formatDate(invite.started_on, { month: 'short' })} bottom={formatDate(invite.started_on, { year: 'numeric' })} line={accent}>
          <Text style={{ fontSize: 18, fontWeight: '700' }}>{invite.started_by} started it</Text>
          <Text style={ui.muted}>
            {invite.memory_count === 0 ? 'No memories yet. Be there for the first one.'
              : `${invite.memory_count} ${invite.memory_count === 1 ? 'memory' : 'memories'} since then. Only the group can see them.`}
          </Text>
          {invite.memory_count > 0 && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              {Array.from({ length: Math.min(invite.memory_count, 3) }, (_, i) => (
                <View key={i} style={styles.locked}><Icon name="lock-outline" size={22} color={accent} /></View>
              ))}
            </View>
          )}
        </LoreStop>
      </View>
      {session ? <JoinButton code={code} invite={invite} accent={accent} /> : <SignedOut code={code} accent={accent} />}
    </ScrollView>
  );
}

// "Jay and Kim are in", "Jay, Kim, Lee and 2 more are in"
function whoIsIn({ faces, member_count }: InvitePreview) {
  const shown = faces.slice(0, member_count > 4 ? 3 : 4).map((f) => f.name);
  if (member_count === 1) return `${shown[0]} is in`;
  const last = member_count > shown.length ? `${member_count - shown.length} more` : shown.pop();
  return `${shown.join(', ')} and ${last} are in`;
}

function JoinButton({ code, invite, accent }: { code: string; invite: InvitePreview; accent: string }) {
  const { setActive, reload } = useActiveGroup();
  const [error, setError] = useState<string | null>(null);

  // For a member this only returns the group, so it also opens one you are already in.
  async function join() {
    const { data, error } = await supabase.rpc('join_group', { code }).single<Group>();
    if (error) return setError(error.message);
    setActive(data.id);
    await reload();
    router.replace('/');
  }

  return (
    <>
      <SubmitButton label={invite.joined ? 'Open' : 'Join group'} style={{ backgroundColor: accent }} onPress={join} />
      {error && <Text style={ui.error}>{error}</Text>}
    </>
  );
}

// The code waits on this device while they make an account, then this screen opens again.
function SignedOut({ code, accent }: { code: string; accent: string }) {
  const go = async (href: '/sign-up' | '/sign-in') => {
    await savePendingInvite(code);
    router.push(href);
  };
  return (
    <>
      <SubmitButton label="Create account to join" style={{ backgroundColor: accent }} onPress={() => go('/sign-up')} />
      <Tap onPress={() => void go('/sign-in')} style={{ paddingVertical: 10, alignItems: 'center' }}>
        <Text style={{ color: accent, fontWeight: '600' }}>I already have an account</Text>
      </Tap>
    </>
  );
}

const styles = StyleSheet.create({
  locked: { flex: 1, aspectRatio: 1, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
});
