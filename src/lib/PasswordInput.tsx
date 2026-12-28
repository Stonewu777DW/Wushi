import { useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { PASSWORD_RULES } from './account';
import { Text } from './Text';
import { colors, placeholder, ui } from './ui';

// A password field with an eye to check what you typed, instead of typing it twice.
// isNew lists the rules underneath and ticks them off while typing.
export function PasswordInput({ isNew = false, value, ...props }: TextInputProps & { value: string; isNew?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ justifyContent: 'center' }}>
        <TextInput {...props} value={value} autoComplete={isNew ? 'new-password' : 'current-password'} style={[ui.input, { paddingRight: 48 }]}
          placeholderTextColor={placeholder} autoCapitalize="none" autoCorrect={false} secureTextEntry={!shown} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? 'Hide password' : 'Show password'}
          onPress={() => setShown(!shown)}
          style={{ position: 'absolute', right: 0, width: 48, height: '100%', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
        </Pressable>
      </View>
      {isNew && PASSWORD_RULES.map((r) => {
        const ok = r.ok(value);
        return (
          <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name={ok ? 'check-circle' : 'circle-outline'} size={16} color={ok ? colors.accent : colors.muted} />
            <Text style={[ui.muted, ok && { color: colors.text }]}>{r.label}</Text>
          </View>
        );
      })}
    </View>
  );
}
