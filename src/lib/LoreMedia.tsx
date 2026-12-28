import type { ReactNode } from 'react';
import { Image, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import type { Shot } from './lore';
import { useMediaUrl } from './media';
import { colors } from './ui';

// The small copy of a photo or video, filling its box. Children sit on top of it.
export function Picture({ shot, style, children }: { shot: Pick<Shot, 'kind' | 'path' | 'thumb_path' | 'caption'>; style: StyleProp<ViewStyle>; children?: ReactNode }) {
  const video = shot.kind === 'video';
  const url = useMediaUrl(shot.thumb_path ?? (video ? null : shot.path));
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.raised }, style]}>
      {url && <Image source={{ uri: url }} accessibilityLabel={shot.caption ?? (video ? 'Video' : 'Photo')} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />}
      {video && (
        <View style={{ position: 'absolute', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="play-circle" size={36} color={colors.text} />
        </View>
      )}
      {children}
    </View>
  );
}

// One memory in a grid. Words are a tile of their own, so they sit next to photos.
export function MemoryTile({ memory, onPress, style, large }: { memory: Shot; onPress: () => void; style: StyleProp<ViewStyle>; large?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={memory.caption ?? `Open ${memory.kind}`} onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.8 }}>
      {memory.kind === 'words' ? (
        <View style={[{ backgroundColor: colors.raised, padding: large ? 18 : 10, justifyContent: 'center' }, style]}>
          <Text numberOfLines={large ? 6 : 5} style={{ fontSize: large ? 19 : 13, lineHeight: large ? 26 : 18, fontWeight: '600' }}>{memory.caption}</Text>
        </View>
      ) : <Picture shot={memory} style={style} />}
    </Pressable>
  );
}
