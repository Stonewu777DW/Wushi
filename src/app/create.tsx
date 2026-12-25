import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Link, router, type Href } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { KindIcon, Tap } from '../lib/Card';
import { colors, ui } from '../lib/ui';

type IconName = keyof typeof Icon.glyphMap;
type Option = { label: string; hint: string; icon: IconName; path: string; kind?: 'friendly' | 'event' | 'bracket' };

const LORE: Option[] = [
  { label: 'Memory', hint: 'Something that happened. Photos, a clip or just words', icon: 'image-plus', path: '/lore/new?size=small' },
  { label: 'Big event', hint: 'A trip or a big night. Everyone fills it, then you vote', icon: 'star-four-points-outline', path: '/lore/new?size=big' },
  { label: 'Quote', hint: 'Someone said something insane', icon: 'format-quote-open', path: '/quotes/new' },
];

// Paths under the active group. Custom activities are general events (kind 'other'), so they share the event screen.
const WUSHI: Option[] = [
  { label: 'Friend bet', hint: 'Call it, friends bet', kind: 'friendly', icon: 'handshake', path: 'friendly/new' },
  { label: 'Golf for coins', hint: 'Play a round for the pot', kind: 'event', icon: 'golf', path: 'events/new?kind=golf' },
  { label: 'Poker night', hint: 'Chips decide the pot', kind: 'event', icon: 'cards-playing', path: 'events/new?kind=poker' },
  { label: 'Other game', hint: 'Anything else, you pick the winner', kind: 'event', icon: 'flag-variant', path: 'events/new?kind=other' },
  { label: 'Bracket', hint: 'Pick winners, best bracket wins', kind: 'bracket', icon: 'tournament', path: 'brackets/new' },
];

// The center + sheet. Each option replaces this sheet with the create screen,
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

  const row = (o: Option, href: string) => (
    <Tap key={o.label} style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 14 }]} onPress={() => router.replace(href as Href)}>
      {o.kind ? <KindIcon kind={o.kind} icon={o.icon} size={44} /> : (
        <View style={{ width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent }}>
          <Icon name={o.icon} size={24} color={colors.onAccent} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', fontSize: 17 }}>{o.label}</Text>
        <Text style={ui.muted}>{o.hint}</Text>
      </View>
      <Icon name="chevron-right" size={18} color={colors.muted} />
    </Tap>
  );

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={ui.heading}>Add lore</Text>
      {LORE.map((o) => row(o, o.path))}
      <Text style={[ui.heading, { marginTop: 14 }]}>Wushi</Text>
      {WUSHI.map((o) => row(o, `/group/${group.id}/${o.path}`))}
    </ScrollView>
  );
}
