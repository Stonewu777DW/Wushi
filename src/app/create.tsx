import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Link, router, type Href } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { KindIcon, Tap } from '../lib/Card';
import { colors, ui } from '../lib/ui';

type IconName = keyof typeof Icon.glyphMap;
type Option = { label: string; hint: string; kind: 'friendly' | 'event' | 'bracket'; icon: IconName; path: string };

// Custom activities are general events (kind 'other'), so they share the event screen.
const OPTIONS: Option[] = [
  { label: 'Friendly wager', hint: 'Call it, friends bet', kind: 'friendly', icon: 'handshake', path: 'friendly/new' },
  { label: 'Golf event', hint: 'Play a round for coins', kind: 'event', icon: 'golf', path: 'events/new?kind=golf' },
  { label: 'Poker night', hint: 'Chips decide the pot', kind: 'event', icon: 'cards-playing', path: 'events/new?kind=poker' },
  { label: 'Custom activity', hint: 'Anything else, you pick the winner', kind: 'event', icon: 'flag-variant', path: 'events/new?kind=other' },
  { label: 'Bracket challenge', hint: 'Pick winners, best bracket wins', kind: 'bracket', icon: 'tournament', path: 'brackets/new' },
];

// The center + sheet. Each option replaces this sheet with the create screen for the active group,
// so back from that screen returns to the tab the user came from.
export default function CreateSheet() {
  const { group, loading, error } = useActiveGroup();

  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;
  if (!group) {
    return (
      <View style={ui.screen}>
        {error && <Text style={ui.error}>{error}</Text>}
        <Text style={ui.muted}>Join or create a group first.</Text>
        <Link href="/groups" replace style={ui.link}>Go to groups</Link>
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={ui.muted}>Creating in {group.name}</Text>
      {OPTIONS.map((o) => (
        <Tap
          key={o.label}
          style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 14 }]}
          onPress={() => router.replace(`/group/${group.id}/${o.path}` as Href)}
        >
          <KindIcon kind={o.kind} icon={o.icon} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: 17 }}>{o.label}</Text>
            <Text style={ui.muted}>{o.hint}</Text>
          </View>
          <Icon name="chevron-right" size={18} color={colors.muted} />
        </Tap>
      ))}
    </ScrollView>
  );
}
