import { router, Stack, ThemeProvider, usePathname } from 'expo-router';
import { HeaderBackButton } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import { View, type ColorValue } from 'react-native';
import { SessionProvider, useSession } from '../lib/session';
import { colors, navTheme } from '../lib/ui';

// Default back arrow, plus a fallback for pages opened by URL (reload, shared link,
// home-screen app reopening): those have no history, so go to the parent route instead.
function BackButton({ canGoBack, tintColor }: { canGoBack?: boolean; tintColor?: ColorValue }) {
  const pathname = usePathname();
  if (!canGoBack && (pathname === '/' || pathname === '/sign-in')) return null;
  const parent = pathname.slice(0, pathname.lastIndexOf('/'));
  // '/group' alone is not a route: a group's parent is the groups list.
  const target = parent === '' || parent === '/group' ? '/' : parent;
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
  if (loading) return null;

  return (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontWeight: '700' },
        headerLeft: ({ canGoBack, tintColor }) => <BackButton canGoBack={canGoBack} tintColor={tintColor} />,
      }}
    >
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ title: 'Wushi' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="index" options={{ title: 'Your groups' }} />
        <Stack.Screen name="profile" options={{ title: 'Profile' }} />
        <Stack.Screen name="group/[id]/index" options={{ title: 'Group' }} />
        <Stack.Screen name="group/[id]/[sport]" options={{ title: 'Sports bets' }} />
        <Stack.Screen name="group/[id]/fantasy" options={{ title: 'Fantasy Football' }} />
      </Stack.Protected>
    </Stack>
  );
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
