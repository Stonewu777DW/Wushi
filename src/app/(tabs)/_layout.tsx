import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';
import { Link, router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { HeaderBackButton } from 'expo-router/react-navigation';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from '../../lib/Text';
import { continueSetup, resetAsked } from '../../lib/account';
import { GroupIcon } from '../../lib/GroupIcon';
import { useActiveGroup } from '../../lib/activeGroup';
import { useBack } from '../../lib/back';
import { useSession } from '../../lib/session';
import { useUnreadCount } from '../../lib/notifications';
import { colors, ui } from '../../lib/ui';
import { Welcome } from '../../lib/Welcome';
import { WuCoin } from '../../lib/WuCoin';

type IconName = keyof typeof Icon.glyphMap;
const icon = (name: IconName) => ({ focused, size }: { focused: boolean; size: number }) => (
  <Icon name={name} size={size} color={focused ? colors.accent : colors.muted} />
);

function GroupSwitcher() {
  const { group } = useActiveGroup();
  const back = useBack();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {back && <HeaderBackButton tintColor={colors.text} displayMode="minimal" onPress={back} />}
      <Link href="/groups" asChild>
        <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: back ? 6 : 16, maxWidth: 200 }}>
          {group?.icon_url && <View style={{ marginRight: 6 }}><GroupIcon group={group} size={26} /></View>}
          <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700', flexShrink: 1 }}>{group?.name ?? 'Klore'}</Text>
          <Icon name="chevron-down" size={16} color={colors.accent} />
        </Pressable>
      </Link>
    </View>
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
          <Icon name="bell-outline" size={22} color={colors.text} />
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

// The center + is a raised accent button that opens the /create sheet instead of switching tabs.
function CreateButton() {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Create"
        onPress={() => router.push('/create')}
        style={{ width: 52, height: 52, borderRadius: 26, marginTop: -14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="plus" size={32} color={colors.onAccent} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { reload, group, loading } = useActiveGroup();
  // Signing in and reopening the app land here, so this is where unfinished setup is picked up.
  const [checked, setChecked] = useState(false);
  useEffect(() => void continueSetup().then(() => setChecked(true)), []);
  useEffect(() => {
    const back = AppState.addEventListener('change', async (state) => {
      if (state === 'active' && await resetAsked()) router.navigate('/reset-request');
    });
    return () => back.remove();
  }, []);
  // Every tab is about the active group, so without one there is only the welcome screen.
  if (!group) return loading || !checked ? <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View> : <Welcome />;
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
      <Tabs.Screen name="index" options={{ title: 'Timeline', tabBarIcon: icon('timeline-outline') }} />
      <Tabs.Screen name="wushi" options={{ title: 'Wushi', tabBarIcon: icon('poker-chip') }} />
      <Tabs.Screen name="add" options={{ title: 'Add', tabBarButton: () => <CreateButton /> }} />
      <Tabs.Screen name="hall" options={{ title: 'Hall of Fame', tabBarIcon: icon('crown-outline') }} />
      <Tabs.Screen name="group" options={{ title: 'Group', tabBarIcon: icon('account-group-outline') }} />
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
