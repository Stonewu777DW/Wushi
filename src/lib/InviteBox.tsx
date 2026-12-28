import { useState } from 'react';
import { View } from 'react-native';
import { Confirm } from './Confirm';
import { SubmitButton } from './SubmitButton';
import { Text } from './Text';
import { useActiveGroup } from './activeGroup';
import { inviteUrl, shareInvite } from './invite';
import { supabase } from './supabase';
import type { Group } from './types';
import { ui } from './ui';

// Share the group's invite link, see when it runs out, or replace it.
export function InviteBox({ group }: { group: Group }) {
  const { reload } = useActiveGroup();
  const [status, setStatus] = useState<string | null>(null);
  const expires = new Date(group.invite_expires_at);
  const expired = expires <= new Date();

  async function renew() {
    const { error } = await supabase.rpc('new_invite', { g: group.id });
    setStatus(error?.message ?? 'New link ready.');
    if (error) return error.message;
    await reload();
    return null;
  }

  if (expired) {
    return (
      <View style={{ gap: 8 }}>
        <Text style={ui.muted}>The last invite link expired. Links work for 7 days.</Text>
        <SubmitButton label="Make a new invite link" onPress={renew} />
        {status && <Text style={ui.muted}>{status}</Text>}
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <SubmitButton label="Invite friends" onPress={() => shareInvite(group).then(
        (r) => setStatus(r === 'copied' ? 'Link copied. Paste it to your friends.' : null),
        () => setStatus(`Send this link to a friend: ${inviteUrl(group.invite_code)}`),
      )} />
      <Text style={ui.muted}>{status ?? `The link works until ${expires.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}.`}</Text>
      <Confirm label="Make a new link" question="The old link stops working for everyone you sent it to." onConfirm={renew} />
    </View>
  );
}
