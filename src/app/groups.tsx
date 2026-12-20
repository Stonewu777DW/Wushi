import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { GroupForms } from '../lib/GroupForms';
import { shareInvite } from '../lib/invite';
import { colors, ui } from '../lib/ui';

// Group switcher and management: pick the active group, invite friends, create or join another.
export default function GroupsScreen() {
  const { groups, group: active, setActive, error } = useActiveGroup();
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={groups}
      keyExtractor={(g) => g.id}
      ListHeaderComponent={error ? <Text style={ui.error}>{error}</Text> : undefined}
      renderItem={({ item }) => {
        const isActive = item.id === active?.id;
        return (
          <View style={[ui.card, isActive && { borderColor: colors.accent }]}>
            <Pressable onPress={() => { setActive(item.id); router.navigate('/'); }}>
              <Text style={{ fontSize: 18, fontWeight: '700' }}>{item.name}</Text>
              <Text style={ui.muted}>{isActive ? 'Active group' : 'Tap to switch'}</Text>
            </Pressable>
            <Pressable onPress={() => shareInvite(item).then((r) => setCopied(r === 'copied' ? item.id : null))}>
              <Text style={ui.link}>{copied === item.id ? 'Invite link copied' : 'Invite friends'}</Text>
            </Pressable>
          </View>
        );
      }}
      ListFooterComponent={
        <View style={{ gap: 12, marginTop: 12 }}>
          <Text style={ui.title}>New group</Text>
          <GroupForms />
        </View>
      }
    />
  );
}
