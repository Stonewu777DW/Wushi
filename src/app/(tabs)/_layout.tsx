import { Pressable, StyleSheet, View } from 'react-native';
import { Link, router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { useSession } from '../../lib/session';
import { useUnreadCount } from '../../lib/notifications';
import { colors } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

type IconName = keyof typeof Ionicons.glyphMap;
const icon = (name: IconName) => ({ focused, size }: { focused: boolean; size: number }) => (
  <Ionicons name={name} size={size} color={focused ? colors.accent : colors.muted} />
);

function GroupSwitcher() {
  const { group } = useActiveGroup();
  return (
    <Link href="/groups" asChild>
      <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, maxWidth: 220 }}>
        <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700' }}>{group?.name ?? 'Wushi'}</Text>
        <Ionicons name="chevron-down" size={16} color={colors.accent} />
      </Pressable>
    </Link>
  );
}

function TopBarRight() {
  const { group, balance } = useActiveGroup();
  const me = useSession().session!.user.id;
  const unread = useUnreadCount(group?.id, me);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16 }}>
      {group && <WuCoin amount={balance} size={20} />}
      <Link href="/notifications" asChild>
        <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}>
          <Ionicons name="notifications-outline" size={22} color={colors.text} />
          {unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
            </View>
          )}
        </Pressable>
      </Link>
    </View>
  );
}

// The center + is a raised yellow button that opens the /create sheet instead of switching tabs.
function CreateButton() {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Create"
        onPress={() => router.push('/create')}
        style={{ width: 52, height: 52, borderRadius: 26, marginTop: -14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name="add" size={32} color={colors.onAccent} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { reload } = useActiveGroup();
  return (
    <Tabs
      // Refresh groups and balance whenever a tab comes back into view (e.g. after placing a bet).
      screenListeners={{ focus: () => void reload() }}
      screenOptions={{
        headerTitle: '',
        headerLeft: () => <GroupSwitcher />,
        headerRight: () => <TopBarRight />,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="my-bets" options={{ title: 'My Bets', tabBarIcon: icon('receipt-outline') }} />
      <Tabs.Screen name="add" options={{ title: 'Create', tabBarButton: () => <CreateButton /> }} />
      <Tabs.Screen name="leaderboard" options={{ title: 'Leaderboard', tabBarIcon: icon('trophy-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle-outline') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: colors.bg,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.onAccent, fontSize: 10, fontWeight: '800', lineHeight: 12 },
});
