import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Link, router, type Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { KindIcon, Tap } from '../lib/Card';
import { colors, ui } from '../lib/ui';

type IconName = keyof typeof Ionicons.glyphMap;
type Option = { label: string; hint: string; kind: 'friendly' | 'event' | 'bracket'; icon: IconName; path: string | null }; // null = coming soon

// Custom activities are general events (kind 'other'), so they share the event screen.
const OPTIONS: Option[] = [
  { label: 'Friendly wager', hint: 'Make a line for the group to bet on', kind: 'friendly', icon: 'people', path: 'friendly/new' },
  { label: 'Golf event', hint: 'Buy-in round, ranked by net score', kind: 'event', icon: 'golf', path: 'events/new?kind=golf' },
  { label: 'Poker night', hint: 'Buy-in game, pot split by chip count', kind: 'event', icon: 'layers', path: 'events/new?kind=poker' },
  { label: 'Custom activity', hint: 'Anything else with a buy-in; you rank the players', kind: 'event', icon: 'flag', path: 'events/new?kind=other' },
  { label: 'Bracket challenge', hint: 'Coming soon', kind: 'bracket', icon: 'git-network', path: null },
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
      {OPTIONS.map((o) => {
        const soon = o.path === null;
        return (
          <Tap
            key={o.label}
            disabled={soon}
            style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 14 }, soon && { opacity: 0.4 }]}
            onPress={() => router.replace(`/group/${group.id}/${o.path}` as Href)}
          >
            <KindIcon kind={o.kind} icon={o.icon} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 17 }}>{o.label}</Text>
              <Text style={ui.muted}>{o.hint}</Text>
            </View>
            {!soon && <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
          </Tap>
        );
      })}
    </ScrollView>
  );
}
