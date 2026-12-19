import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { ui } from '../lib/ui';

// The center + sheet. Each option opens the existing create screen for the active group.
export default function CreateSheet() {
  const { group } = useActiveGroup();
  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group first.</Text></View>;
  const base = `/group/${group.id}`;
  const options: { label: string; hint: string; href: Href }[] = [
    { label: 'Friendly wager', hint: 'Make a line for the group', href: `${base}/friendly/new` as Href },
    { label: 'Event', hint: 'Golf, poker or anything with a buy-in', href: `${base}/events/new` as Href },
  ];
  return (
    <View style={ui.screen}>
      <Text style={ui.muted}>Creating in {group.name}</Text>
      {options.map((o) => (
        <Pressable key={o.label} style={ui.card} onPress={() => router.replace(o.href)}>
          <Text style={{ fontWeight: '700' }}>{o.label}</Text>
          <Text style={ui.muted}>{o.hint}</Text>
        </Pressable>
      ))}
    </View>
  );
}
