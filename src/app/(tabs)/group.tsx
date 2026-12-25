import { ScrollView } from 'react-native';
import { Text } from '../../lib/Text';
import { Card } from '../../lib/Card';
import { useMembers } from '../../lib/members';
import { colors, ui } from '../../lib/ui';

// Placeholder: built by the Group thread. The links keep every existing screen reachable until then.
export default function GroupScreen() {
  const { members } = useMembers();
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={ui.title}>Group</Text>
      <Text style={ui.muted}>{members.map((m) => m.name).join(', ')}</Text>
      <Card href="/look"><Text>Group look</Text></Card>
      <Card href="/groups"><Text>Switch or invite</Text></Card>
      <Card href="/profile"><Text>Your profile</Text></Card>
    </ScrollView>
  );
}
