import { useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { colors, placeholder, ui } from './ui';

// A password field with an eye to check what you typed, instead of typing it twice.
export function PasswordInput(props: TextInputProps) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ justifyContent: 'center' }}>
      <TextInput {...props} style={[ui.input, { paddingRight: 48 }]} placeholderTextColor={placeholder} autoCapitalize="none" autoCorrect={false} secureTextEntry={!shown} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? 'Hide password' : 'Show password'}
        onPress={() => setShown(!shown)}
        style={{ position: 'absolute', right: 0, width: 48, height: '100%', alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
      </Pressable>
    </View>
  );
}
