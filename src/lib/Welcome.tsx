import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tap } from './Card';
import { GroupForms } from './GroupForms';
import { InstallHint } from './InstallHint';
import { LoreHeader } from './LoreHeader';
import { SubmitButton } from './SubmitButton';
import { Text } from './Text';
import { useActiveGroup } from './activeGroup';
import { useSession } from './session';
import { supabase } from './supabase';
import { colors, ui } from './ui';

// In place of the tabs for someone with no group yet.
export function Welcome() {
  const { error, reload } = useActiveGroup();
  const username = useSession().session!.user.user_metadata.username;
  const { top } = useSafeAreaInsets();

  // The groups failed to load, so this may not be a new person at all.
  if (error) {
    return (
      <View style={[ui.screen, { justifyContent: 'center' }]}>
        <Text style={ui.error}>Couldn't load your groups: {error}</Text>
        <SubmitButton label="Try again" onPress={reload} />
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingTop: 16 + top, gap: 16 }} keyboardShouldPersistTaps="handled">
      <LoreHeader title="Your lore starts here">
        <Text style={ui.muted}>Klore is for a group of friends. Join yours, or start it and invite them.</Text>
      </LoreHeader>
      <GroupForms />
      <InstallHint />
      <Tap onPress={() => void supabase.auth.signOut()} style={{ paddingVertical: 10, alignItems: 'center' }}>
        <Text style={ui.muted}>Signed in as @{username}. Sign out</Text>
      </Tap>
    </ScrollView>
  );
}
