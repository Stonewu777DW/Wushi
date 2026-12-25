import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SubmitButton } from './SubmitButton';
import { Text } from './Text';
import { useActiveGroup } from './activeGroup';
import { parseInvite } from './invite';
import { supabase } from './supabase';
import type { Group } from './types';
import { placeholder, ui } from './ui';

// Join a group by invite (its preview opens first), or start one: it becomes the active group and Groups opens, to invite friends.
export function GroupForms() {
  const { setActive, reload } = useActiveGroup();
  const [invite, setInvite] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function create() {
    const { data, error } = await supabase.rpc('create_group', { group_name: name.trim() }).single<Group>();
    if (error) return setError(error.message);
    setError(null);
    setName('');
    setActive(data.id);
    await reload();
    router.navigate('/groups');
  }

  return (
    <View style={{ gap: 28 }}>
      <View style={{ gap: 10 }}>
        <Text style={ui.heading}>Got an invite?</Text>
        <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Paste the link or code" autoCapitalize="none" autoCorrect={false}
          value={invite} onChangeText={setInvite} />
        <SubmitButton label="See the group" disabled={!invite.trim()} onPress={async () => router.push(`/join/${encodeURIComponent(parseInvite(invite))}`)} />
      </View>
      <View style={{ gap: 10 }}>
        <Text style={ui.heading}>Start a group</Text>
        <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Group name" maxLength={40} value={name} onChangeText={setName} />
        <SubmitButton variant="outline" label="Create group" disabled={!name.trim()} onPress={create} />
        {error && <Text style={ui.error}>{error}</Text>}
      </View>
    </View>
  );
}
