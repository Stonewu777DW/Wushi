import { View } from 'react-native';
import { Link, type Href } from 'expo-router';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { SPORTS } from '../../lib/sports';
import { ui } from '../../lib/ui';

// Placeholder until the unified Activity model lands: links to where each kind of bet lives today.
export default function MyBetsScreen() {
  const { group } = useActiveGroup();
  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group to start betting.</Text></View>;
  const base = `/group/${group.id}`;
  return (
    <View style={ui.screen}>
      <Text style={ui.muted}>One list of all your bets is coming soon. For now, find them here:</Text>
      <Link href={`${base}/friendly` as Href} style={[ui.row, ui.link]}>Friendly wagers</Link>
      {SPORTS.map((s) => (
        <Link key={s.key} href={`${base}/${s.key}` as Href} style={[ui.row, ui.link]}>{s.label}</Link>
      ))}
      <Link href={`${base}/fantasy` as Href} style={[ui.row, ui.link]}>Fantasy Football</Link>
      <Link href={`${base}/events` as Href} style={[ui.row, ui.link]}>Events</Link>
    </View>
  );
}
