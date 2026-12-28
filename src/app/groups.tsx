import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Tap } from '../lib/Card';
import { GroupIcon } from '../lib/GroupIcon';
import { GroupForms } from '../lib/GroupForms';
import { InviteBox } from '../lib/InviteBox';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { supabase } from '../lib/supabase';
import { colors, ui } from '../lib/ui';

// Group switcher: pick the active group and invite friends to it, join another or start one.
export default function GroupsScreen() {
  const { groups, group: active, setActive, error } = useActiveGroup();
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    void supabase.from('groups').select('id, group_members(count)').returns<{ id: string; group_members: { count: number }[] }[]>()
      .then(({ data }) => data && setCounts(Object.fromEntries(data.map((g) => [g.id, g.group_members[0].count]))));
  }, [groups]);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      {error && <Text style={ui.error}>{error}</Text>}
      {groups.map((g) => {
        const isActive = g.id === active?.id;
        const count = counts[g.id];
        return (
          <View key={g.id} style={[ui.card, { gap: 14 }, isActive && { borderColor: colors.accentLine, borderTopColor: colors.accentLine }]}>
            <Tap label={isActive ? `${g.name}, open now` : `Switch to ${g.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}
              onPress={() => { setActive(g.id); router.navigate('/'); }}>
              <GroupIcon group={g} size={48} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700' }}>{g.name}</Text>
                <Text style={ui.muted}>{count ? `${count} ${count === 1 ? 'member' : 'members'}` : ' '}</Text>
              </View>
              <Icon name={isActive ? 'check-circle' : 'chevron-right'} size={22} color={isActive ? colors.accent : colors.muted} />
            </Tap>
            {isActive && count < 3 && <Text style={ui.muted}>Lore takes at least 3 people. Send them the link.</Text>}
            {isActive && <InviteBox group={g} />}
          </View>
        );
      })}
      <View style={{ marginTop: groups.length ? 20 : 0 }}><GroupForms /></View>
    </ScrollView>
  );
}
