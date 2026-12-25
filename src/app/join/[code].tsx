import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AvatarStack } from '../../lib/Avatar';
import { Tap } from '../../lib/Card';
import { GroupIcon } from '../../lib/GroupIcon';
import { LoreHeader } from '../../lib/LoreHeader';
import { SubmitButton } from '../../lib/SubmitButton';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { fetchInvite, savePendingInvite } from '../../lib/invite';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { ACCENTS, DEFAULT_THEME } from '../../lib/theme';
import type { Group, InvitePreview } from '../../lib/types';
import { colors, ui } from '../../lib/ui';

// An invite link: /join/CODE. Shows the group in its own color before anyone joins, signed in or not.
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session } = useSession();
  const [invite, setInvite] = useState<InvitePreview | null>(); // null: no such invite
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
        <LoreHeader title="This invite doesn't work"><Text style={ui.muted}>Check the link, or ask your friend to send it again.</Text></LoreHeader>
        <Tap style={ui.buttonOutline} onPress={() => router.replace(session ? '/' : '/sign-in')}>
          <Text style={ui.buttonOutlineText}>{session ? 'Go to Klore' : 'Go to sign in'}</Text>
        </Tap>
      </View>
    );
  }

  const accent = ACCENTS[invite.theme.accent ?? DEFAULT_THEME.accent];
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <LoreHeader title={invite.name} line={accent}>
        <Text style={ui.muted}>{invite.joined ? "You're already in this group." : "You're invited to keep the lore with them."}</Text>
      </LoreHeader>
      <View style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 8 }]}>
        <GroupIcon group={invite} size={64} />
        <View style={{ flex: 1, gap: 8 }}>
          <AvatarStack people={invite.faces} size={32} />
          <Text style={ui.muted}>{whoIsIn(invite)}</Text>
        </View>
      </View>
      {session ? <JoinButton code={code} invite={invite} accent={accent} /> : <SignedOut code={code} accent={accent} />}
    </ScrollView>
  );
}

// "Jay and Kim", "Jay, Kim, Lee and 2 more"
function whoIsIn({ faces, member_count }: InvitePreview) {
  const shown = faces.slice(0, member_count > 4 ? 3 : 4).map((f) => f.name);
  const last = member_count > shown.length ? `${member_count - shown.length} more` : shown.pop();
  return shown.length ? `${shown.join(', ')} and ${last}` : last;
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
  const go = async (mode: 'up' | 'in') => {
    await savePendingInvite(code);
    router.replace(`/sign-in?mode=${mode}`);
  };
  return (
    <>
      <SubmitButton label="Create account to join" style={{ backgroundColor: accent }} onPress={() => go('up')} />
      <Tap onPress={() => void go('in')} style={{ paddingVertical: 10, alignItems: 'center' }}>
        <Text style={{ color: accent, fontWeight: '600' }}>I already have an account</Text>
      </Tap>
    </>
  );
}
