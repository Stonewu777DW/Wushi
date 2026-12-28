import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import { colors, ui } from './ui';

// A full-screen layer over the current screen, in the same phone-width column.
export function Overlay({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', backgroundColor: colors.surface }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 430, backgroundColor: colors.bg }}>{children}</View>
      </View>
    </Modal>
  );
}

export function CloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onPress} hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="close" size={26} color={colors.text} />
    </Pressable>
  );
}

// A form on top of a screen: title, close, scrolling content.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Overlay onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 8, paddingVertical: 10 }}>
        <Text style={ui.heading}>{title}</Text>
        <CloseButton onPress={onClose} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14 }}>{children}</ScrollView>
    </Overlay>
  );
}
