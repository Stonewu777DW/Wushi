import { router, Stack, ThemeProvider, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { HeaderBackButton } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import { View, type ColorValue } from 'react-native';
import { ActiveGroupProvider } from '../lib/activeGroup';
import { usePushSetup } from '../lib/push';
import { SessionProvider, useSession } from '../lib/session';
import { colors, navTheme } from '../lib/ui';

// Where back goes from pages one level down that don't belong to the timeline.
const PARENTS: Record<string, Href> = {
  '/sign-up': '/start', '/sign-in': '/start', '/forgot': '/sign-in',
  '/profile': '/group', '/recovery': '/profile',
};

// Default back arrow, plus a fallback for pages opened by URL (reload, shared link,
// home-screen app reopening): those have no history, so go to the parent route instead.
function BackButton({ canGoBack, tintColor }: { canGoBack?: boolean; tintColor?: ColorValue }) {
  const pathname = usePathname();
  const { first } = useGlobalSearchParams<{ first?: string }>();
  // Setup steps only go forward: the account already exists.
  if (pathname === '/create-profile' || (pathname === '/recovery' && first)) return null;
  const parent = pathname.slice(0, pathname.lastIndexOf('/'));
  // Wushi's feature screens (/group/<id>/...) go back to the Wushi tab; single-segment and lore pages to the timeline.
  const target: Href = PARENTS[pathname] ?? (/^\/group\/[^/]+$/.test(parent) ? '/wushi' : parent === '' || parent === '/lore' || parent === '/awards' || parent === '/join' ? '/' : (parent as Href));
  return (
    <HeaderBackButton
      tintColor={tintColor}
      displayMode="minimal"
      onPress={() => (canGoBack ? router.back() : router.replace(target))}
    />
  );
}

function RootStack() {
  const { session, loading } = useSession();
  usePushSetup(session?.user.id, loading);
  if (loading) return null;

  const stack = (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontWeight: '700' },
        headerLeft: ({ canGoBack, tintColor }) => <BackButton canGoBack={canGoBack} tintColor={tintColor} />,
      }}
    >
      {/* Invite links work signed in or out. */}
      <Stack.Screen name="join/[code]" options={{ title: 'Invite' }} />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="start" options={{ title: 'Klore', headerShown: false }} />
        <Stack.Screen name="sign-up" options={{ title: 'Create account' }} />
        <Stack.Screen name="sign-in" options={{ title: 'Sign in' }} />
        <Stack.Screen name="forgot" options={{ title: 'Forgot password' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="groups" options={{ title: 'Groups' }} />
        <Stack.Screen name="create" options={{ title: 'Create', presentation: 'modal' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="profile" options={{ title: 'Your profile' }} />
        <Stack.Screen name="recovery" options={{ title: 'Secret question' }} />
        <Stack.Screen name="reset-request" options={{ title: 'Password reset' }} />
        <Stack.Screen name="create-profile" options={{ title: 'Your profile' }} />
        <Stack.Screen name="look" options={{ title: 'Group look' }} />
        <Stack.Screen name="member/[id]" options={{ title: '' }} />
        <Stack.Screen name="lore/new" options={{ title: 'Add lore' }} />
        <Stack.Screen name="lore/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="lore/[id]/vote" options={{ title: 'Pick core memories' }} />
        <Stack.Screen name="quotes/index" options={{ title: 'Quotes' }} />
        <Stack.Screen name="quotes/new" options={{ title: 'Add a quote' }} />
        <Stack.Screen name="hall/[board]" options={{ title: '' }} />
        <Stack.Screen name="hall/entry/[id]" options={{ title: '' }} />
        <Stack.Screen name="awards/[year]" options={{ title: 'Awards' }} />
        <Stack.Screen name="my-bets" options={{ title: 'My bets' }} />
        <Stack.Screen name="leaderboard" options={{ title: 'Leaderboard' }} />
        {/* Feature screens push over the tabs. Titles are set here so the header never shows the route path while a screen loads. */}
        <Stack.Screen name="group/[id]/index" options={{ headerShown: false }} />
        <Stack.Screen name="group/[id]/[sport]" options={{ title: 'Sports' }} />
        <Stack.Screen name="group/[id]/golf" options={{ title: 'Golf' }} />
        <Stack.Screen name="group/[id]/friendly/index" options={{ title: 'Friendly bets' }} />
        <Stack.Screen name="group/[id]/friendly/new" options={{ title: 'Make a line' }} />
        <Stack.Screen name="group/[id]/friendly/[betId]" options={{ title: 'Friendly bet' }} />
        <Stack.Screen name="group/[id]/events/index" options={{ title: 'Events' }} />
        <Stack.Screen name="group/[id]/events/new" options={{ title: 'Host an event' }} />
        <Stack.Screen name="group/[id]/events/[eid]" options={{ title: 'Event' }} />
        <Stack.Screen name="group/[id]/brackets/index" options={{ title: 'Brackets' }} />
        <Stack.Screen name="group/[id]/brackets/new" options={{ title: 'New bracket' }} />
        <Stack.Screen name="group/[id]/brackets/[bid]" options={{ title: 'Bracket' }} />
      </Stack.Protected>
    </Stack>
  );
  // Keyed by user so signing in as someone else starts with a fresh group list.
  return session ? <ActiveGroupProvider key={session.user.id} userId={session.user.id}>{stack}</ActiveGroupProvider> : stack;
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <ThemeProvider value={navTheme}>
        <StatusBar style="light" />
        {/* Phone-width column, so the web build looks like the app on a wide screen. */}
        <View style={{ flex: 1, alignItems: 'center', backgroundColor: colors.surface }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 430, backgroundColor: colors.bg }}>
            <RootStack />
          </View>
        </View>
      </ThemeProvider>
    </SessionProvider>
  );
}
