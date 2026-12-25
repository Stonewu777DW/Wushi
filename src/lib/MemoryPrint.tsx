// A memory shown whole, like a photo print: sized to its own shape inside the space it gets, never cropped.
// Used by the voting pile and the reveal.
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Tap } from './Card';
import type { Memory } from './klore';
import { useMediaUrl } from './media';
import { Text } from './Text';
import { colors, ui } from './ui';

export type Size = { width: number; height: number };

const CAPTION_HEIGHT = 92; // room kept under a photo for its words

// The largest box with the memory's shape that fits. Words get a square-ish card of their own.
function fit(m: Memory, room: Size): Size {
  const shape = m.width && m.height ? m.width / m.height : 1;
  const width = Math.min(room.width, (room.height - CAPTION_HEIGHT) * shape);
  return { width, height: width / shape };
}

export function MemoryPrint({ memory: m, room, by, play = true, style }: { memory: Memory; room: Size; by: string; play?: boolean; style?: StyleProp<ViewStyle> }) {
  if (m.kind === 'words') {
    const long = (m.caption?.length ?? 0) > 180;
    return (
      <View style={[styles.print, styles.words, { width: room.width, minHeight: Math.min(room.height, room.width * 0.8), maxHeight: room.height }, style]}>
        <Text style={long ? styles.longWords : styles.shortWords}>{m.caption}</Text>
        <Text style={ui.muted}>Added by {by}</Text>
      </View>
    );
  }
  const size = fit(m, room);
  return (
    <View style={[styles.print, { width: size.width }, style]}>
      {m.kind === 'video' ? <Clip path={m.path} size={size} play={play} /> : <Photo path={m.thumb_path ?? m.path} size={size} label={m.caption ?? 'Photo'} />}
      <View style={styles.caption}>
        {m.caption && <Text numberOfLines={2} style={styles.captionText}>{m.caption}</Text>}
        <Text style={ui.muted}>Added by {by}</Text>
      </View>
    </View>
  );
}

function Photo({ path, size, label }: { path: string | null; size: Size; label: string }) {
  const url = useMediaUrl(path);
  return <View style={[size, styles.blank]}>{url && <Image source={{ uri: url }} style={size} accessibilityLabel={label} />}</View>;
}

function Clip({ path, size, play }: { path: string | null; size: Size; play: boolean }) {
  const url = useMediaUrl(path);
  return <View style={[size, styles.blank]}>{url && play && <Player url={url} size={size} />}</View>;
}

// Clips loop on their own. They start silent, because browsers block sound until a tap.
function Player({ url, size }: { url: string; size: Size }) {
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
  });
  useEffect(() => player.play(), [player]); // after mount: on web, play() does nothing before the view exists
  return (
    <>
      <VideoView player={player} style={size} contentFit="contain" nativeControls={false} playsInline />
      <Tap
        label={muted ? 'Sound on' : 'Sound off'}
        style={styles.sound}
        onPress={() => {
          player.muted = !muted;
          setMuted(!muted);
        }}
      >
        <Icon name={muted ? 'volume-off' : 'volume-high'} size={20} color={colors.text} />
      </Tap>
    </>
  );
}

const styles = StyleSheet.create({
  print: { backgroundColor: colors.surface, borderRadius: 6, borderWidth: 1, borderColor: colors.edge, overflow: 'hidden' },
  blank: { backgroundColor: colors.raised },
  caption: { padding: 14, gap: 2 },
  captionText: { fontSize: 18, fontWeight: '700', lineHeight: 23 },
  words: { padding: 24, justifyContent: 'space-between', gap: 20 },
  shortWords: { fontSize: 27, lineHeight: 35, fontWeight: '700', letterSpacing: -0.4 },
  longWords: { fontSize: 18, lineHeight: 26, fontWeight: '500', flexShrink: 1, overflow: 'hidden' },
  sound: { position: 'absolute', right: 10, bottom: 10, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
});
