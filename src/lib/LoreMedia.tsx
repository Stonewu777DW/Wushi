import { useState, type ReactNode } from 'react';
import { Image, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import type { Shot } from './lore';
import { setFire } from './lore';
import type { Lore } from './klore';
import { useMediaUrl } from './media';
import { colors, ui } from './ui';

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

// Fire on small lore. Shows the tap at once and takes it back if saving fails.
export function FireButton({ lore, me, fires }: { lore: Pick<Lore, 'id' | 'group_id' | 'title'>; me: string; fires: { user_id: string }[] }) {
  const [on, setOn] = useState(fires.some((f) => f.user_id === me));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const count = fires.filter((f) => f.user_id !== me).length + (on ? 1 : 0);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setOn(!on);
    try {
      await setFire(lore, me, !on);
    } catch {
      setOn(on);
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${on ? 'Take back fire' : 'Fire'}: ${lore.title}, ${count}`}
        onPress={toggle}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, minWidth: 44, height: 44, marginVertical: -9 }}
      >
        <Icon name="fire" size={22} color={on ? colors.accent : colors.muted} />
        {count > 0 && <Text style={[ui.number, { fontSize: 14, color: on ? colors.accent : colors.muted }]}>{count}</Text>}
      </Pressable>
      {failed && <Text style={[ui.error, { fontSize: 12 }]}>Not saved</Text>}
    </View>
  );
}
