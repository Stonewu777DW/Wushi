import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from './Text';
import { supabase } from './supabase';
import { useActiveGroup } from './activeGroup';
import type { Group } from './types';
import { colors, placeholder, ui } from './ui';

// Create a group or join one by invite code; either way it becomes the active group and Home opens.
export function GroupForms() {
  const { setActive, reload } = useActiveGroup();
  const [newName, setNewName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(fn: 'create_group' | 'join_group', args: Record<string, string>) {
    setBusy(true);
    const { data, error } = await supabase.rpc(fn, args).single<Group>();
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    setActive(data.id);
    await reload();
    setBusy(false);
    setNewName('');
    setInviteCode('');
    setError(null);
    router.navigate('/');
  }

  return (
    <View style={{ gap: 12 }}>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="New group name" value={newName} onChangeText={setNewName} />
      <Pressable style={ui.button} disabled={busy || !newName.trim()} onPress={() => call('create_group', { group_name: newName.trim() })}>
        <Text style={ui.buttonText}>Create group</Text>
      </Pressable>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Invite code" autoCapitalize="characters" value={inviteCode} onChangeText={setInviteCode} />
      <Pressable style={ui.buttonOutline} disabled={busy || !inviteCode.trim()} onPress={() => call('join_group', { code: inviteCode.trim() })}>
        <Text style={ui.buttonOutlineText}>Join group</Text>
      </Pressable>
      {busy && <ActivityIndicator color={colors.accent} />}
      {error && <Text style={ui.error}>{error}</Text>}
    </View>
  );
}
