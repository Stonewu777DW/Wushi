// Full-screen look at one memory at a time: swipe, arrows or arrow keys to move, everyone's version of it below.
import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import type { Memory } from './klore';
import { deleteMemory, messageOf, updateCaption, updateLore, type LorePage } from './lore';
import { downloadMedia, useMediaUrl } from './media';
import { CloseButton, Overlay } from './Sheet';
import { Stories } from './Stories';
import { SubmitButton } from './SubmitButton';
import { colors, ui } from './ui';

// The small copy shows at once and the original loads over it. If the browser can't show the original (a HEIC photo
// in Chrome), the small copy simply stays.
function Photo({ memory }: { memory: Memory }) {
  const small = useMediaUrl(memory.thumb_path);
  const full = useMediaUrl(memory.path);
  const fill = { position: 'absolute', width: '100%', height: '100%' } as const;
  return (
    <>
      {small && <Image source={{ uri: small }} resizeMode="contain" style={fill} />}
      {full && <Image source={{ uri: full }} resizeMode="contain" accessibilityLabel={memory.caption ?? 'Photo'} style={fill} />}
    </>
  );
}

function Video({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: '100%', height: '100%' }} />;
}

function Clip({ memory }: { memory: Memory }) {
  const url = useMediaUrl(memory.path);
  return url ? <Video key={url} url={url} /> : null;
}

export function MemoryViewer({ lore, memories, start, me, nameOf, onChanged, onClose }: {
  lore: LorePage;
  memories: Memory[];
  start: string;
  me: string;
  nameOf: (id: string | null) => string;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [id, setId] = useState(start);
  const [mode, setMode] = useState<'view' | 'caption' | 'delete'>('view');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const touch = useRef({ x: 0, y: 0 });
  const index = Math.max(0, memories.findIndex((m) => m.id === id));
  const memory = memories[index];

  function go(step: number) {
    const next = memories[index + step];
    if (!next) return;
    setId(next.id);
    setMode('view');
    setError(null);
  }

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, textarea, video')) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function run(work: () => Promise<unknown>) {
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    }
  }

  const words = memory.kind === 'words';
  const mine = memory.created_by === me;
  const action = (icon: keyof typeof Icon.glyphMap, text: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [ui.pill, { flexDirection: 'row', alignItems: 'center', gap: 6 }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={17} color={colors.accent} />
      <Text style={{ fontSize: 14, fontWeight: '600' }}>{text}</Text>
    </Pressable>
  );
  const arrow = (step: number, icon: 'chevron-left' | 'chevron-right', text: string) => memories[index + step] && (
    <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={() => go(step)} style={{ position: 'absolute', top: '50%', marginTop: -24, [step < 0 ? 'left' : 'right']: 4, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <Icon name={icon} size={30} color={colors.text} />
    </Pressable>
  );

  return (
    <Overlay onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 8 }}>
        <CloseButton onPress={onClose} />
        <Text style={[ui.muted, ui.number]}>{index + 1} of {memories.length}</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView key={memory.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <View
          onTouchStart={(e) => { touch.current = { x: e.nativeEvent.changedTouches[0].pageX, y: e.nativeEvent.changedTouches[0].pageY }; }}
          onTouchEnd={(e) => {
            const end = e.nativeEvent.changedTouches[0];
            const dx = end.pageX - touch.current.x;
            if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(end.pageY - touch.current.y)) go(dx < 0 ? 1 : -1);
          }}
          style={{ height: 460, justifyContent: 'center', backgroundColor: words ? colors.surface : colors.bg }}
        >
          {memory.kind === 'photo' && <Photo memory={memory} />}
          {memory.kind === 'video' && <Clip memory={memory} />}
          {words && <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 56, paddingVertical: 24 }}><Text style={{ fontSize: 23, lineHeight: 32, fontWeight: '700', letterSpacing: -0.3 }}>{memory.caption}</Text></ScrollView>}
          {arrow(-1, 'chevron-left', 'Previous')}
          {arrow(1, 'chevron-right', 'Next')}
        </View>

        <View style={{ padding: 16, gap: 14 }}>
          <View style={{ gap: 2 }}>
            {!words && memory.caption && <Text style={{ fontSize: 19, fontWeight: '700' }}>{memory.caption}</Text>}
            <Text style={ui.muted}>Added by {mine ? 'you' : nameOf(memory.created_by)}{memory.core ? '. Core memory' : ''}</Text>
          </View>

          {mode === 'caption' ? (
            <View style={{ gap: 10 }}>
              <TextInput style={ui.input} autoFocus multiline={words} accessibilityLabel="Caption" maxLength={500} value={caption} onChangeText={setCaption} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <SubmitButton label="Cancel" variant="outline" style={{ flex: 1 }} onPress={async () => setMode('view')} />
                <SubmitButton label="Save" style={{ flex: 1 }} disabled={words && !caption.trim()} onPress={async () => { if (await run(async () => { await updateCaption(memory.id, caption); await onChanged(); })) setMode('view'); }} />
              </View>
            </View>
          ) : mode === 'delete' ? (
            <View style={{ gap: 10 }}>
              <Text>Delete this memory for everyone?</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <SubmitButton label="Keep it" variant="outline" style={{ flex: 1 }} onPress={async () => setMode('view')} />
                <SubmitButton label="Delete" variant="danger" style={{ flex: 1 }} onPress={() => run(async () => { await deleteMemory(memory); onClose(); await onChanged(); })} />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {memory.path && action('download', 'Download', () => void run(() => downloadMedia(memory.path!, `${lore.title} ${index + 1}`)))}
              {memory.kind === 'photo' && lore.cover_id !== memory.id && action('image-outline', 'Make cover', () => void run(async () => { await updateLore(lore.id, { cover_id: memory.id }); await onChanged(); }))}
              {mine && action('pencil-outline', words ? 'Edit' : 'Caption', () => { setCaption(memory.caption ?? ''); setMode('caption'); })}
              {mine && action('trash-can-outline', 'Delete', () => setMode('delete'))}
            </View>
          )}
          {error && <Text style={ui.error}>{error}</Text>}

          <Stories lore={lore} memoryId={memory.id} me={me} nameOf={nameOf} onChanged={onChanged} />
        </View>
      </ScrollView>
    </Overlay>
  );
}
