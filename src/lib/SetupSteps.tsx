import { View } from 'react-native';
import { Text } from './Text';
import { colors, ui } from './ui';

// Where a new account is: 1 username, contact and password, 2 secret question, 3 profile.
export function SetupSteps({ step }: { step: 1 | 2 | 3 }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3].map((n) => <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= step ? colors.accent : colors.border }} />)}
      </View>
      <Text style={ui.muted}>Step {step} of 3</Text>
    </View>
  );
}
