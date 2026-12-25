// The fields for making and editing lore: when, who was there, and the memories themselves.
import { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from './Avatar';
import { Text } from './Text';
import { today } from './klore';
import { addMemory, messageOf, type Draft } from './lore';
import { MAX_VIDEO_SECONDS, pickMedia } from './media';
import type { Member } from './members';
import { colors, placeholder, ui } from './ui';

export const label = { fontWeight: '700' as const, fontSize: 15 };

export function Chip({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[ui.pill, on && ui.pillActive]}>
      <Text style={on ? ui.pillActiveText : undefined}>{text}</Text>
    </Pressable>
  );
}

const validDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));

// Any day, past ones included. The browser's own date picker on web, typed on phones. Reports '' while it isn't a date.
export function DateField({ name, value, onChange, min, max }: { name: string; value: string; onChange: (date: string) => void; min?: string; max?: string }) {
  const [text, setText] = useState(value);
  if (Platform.OS === 'web') {
    return <input type="date" aria-label={name} value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} style={{ ...StyleSheet.flatten(ui.input) as object, borderStyle: 'solid', colorScheme: 'dark', fontFamily: 'system-ui, sans-serif', boxSizing: 'border-box', width: '100%', minHeight: 46 }} />;
  }
  return <TextInput style={ui.input} accessibilityLabel={name} placeholder="2026-12-31" placeholderTextColor={placeholder} value={text} onChangeText={(t) => { setText(t); onChange(validDate(t) ? t : ''); }} />;
}

// Is this a range the database will take? Small lore is one day that has already happened.
export const datesOk = (size: 'big' | 'small', starts: string, ends: string) =>
  validDate(starts) && (size === 'small' ? starts <= today() : validDate(ends) && ends >= starts);

// Whoever adds lore was there, so they stay picked (locked).
export function PeoplePicker({ members, picked, locked, onChange }: { members: Member[]; picked: string[]; locked?: string; onChange: (ids: string[]) => void }) {
  const all = members.every((m) => picked.includes(m.id));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Chip text="Everyone" on={all} onPress={() => onChange(all && locked ? [locked] : [...new Set([...picked, ...members.map((m) => m.id)])])} />
      {members.map((m) => {
        const on = picked.includes(m.id);
        return (
          <Pressable
            key={m.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: m.id === locked }}
            accessibilityLabel={m.name}
            disabled={m.id === locked}
            onPress={() => onChange(on ? picked.filter((id) => id !== m.id) : [...picked, m.id])}
            style={[ui.pill, { flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 6, paddingVertical: 5 }, on && { borderColor: colors.accent, backgroundColor: colors.accentDim }]}
          >
            <Avatar url={m.avatar_url} name={m.name} size={24} />
            <Text style={on ? { fontWeight: '700' } : { color: colors.muted }}>{m.id === locked ? 'You' : m.name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

let nextKey = 0;
export const newDraft = (media: Draft['media'], caption = ''): Draft => ({ key: String(nextKey++), media, caption });

// Photos, videos and words waiting to be added. limit is how many files still fit.
export function MemoryTray({ drafts, onChange, limit, disabled }: { drafts: Draft[]; onChange: (drafts: Draft[]) => void; limit: number; disabled: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const left = limit - drafts.filter((d) => d.media).length;

  async function pick() {
    setError(null);
    try {
      const files = await pickMedia(left);
      if (files.length) onChange([...drafts, ...files.map((f) => newDraft(f))]);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const add = (icon: 'image-plus' | 'format-text', text: string, onPress: () => void, off: boolean) => (
    <Pressable accessibilityRole="button" disabled={off} onPress={onPress} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, minHeight: 52, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.edge }, (pressed || off) && { opacity: 0.5 }]}>
      <Icon name={icon} size={20} color={colors.accent} />
      <Text style={{ fontWeight: '700', fontSize: 15 }}>{text}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 10 }}>
      {drafts.map((d) => (
        <View key={d.key} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          {d.media && (
            <View style={{ width: 64, height: 64, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              {d.media.kind === 'photo' ? <Image source={{ uri: d.media.uri }} style={{ width: 64, height: 64 }} /> : <Icon name="video-outline" size={26} color={colors.text} />}
            </View>
          )}
          <TextInput
            style={[ui.input, { flex: 1, minWidth: 0 }, !d.media && { minHeight: 88 }]}
            multiline={!d.media}
            editable={!disabled}
            autoFocus={!d.media && !d.caption}
            placeholder={d.media ? 'Caption, if it needs one' : 'What happened?'}
            placeholderTextColor={placeholder}
            maxLength={500}
            value={d.caption}
            onChangeText={(caption) => onChange(drafts.map((x) => (x.key === d.key ? { ...x, caption } : x)))}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Remove" disabled={disabled} hitSlop={8} onPress={() => onChange(drafts.filter((x) => x.key !== d.key))} style={{ padding: 6 }}>
            <Icon name="close" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {add('image-plus', 'Photos, video', pick, disabled || left <= 0)}
        {add('format-text', 'Words', () => onChange([...drafts, newDraft(null)]), disabled)}
      </View>
      <Text style={[ui.muted, { fontSize: 13 }]}>{left > 0 ? `Photos keep full quality. Videos up to ${MAX_VIDEO_SECONDS} seconds.` : 'That is all the photos and videos that fit here.'}</Text>
      {error && <Text style={ui.error}>{error}</Text>}
    </View>
  );
}

// Empty words boxes are dropped instead of blocking the save.
export const readyDrafts = (drafts: Draft[]) => drafts.filter((d) => d.media || d.caption.trim());

// Uploads one by one and takes each off the tray once saved, so after a failure "try again" only sends what is left.
export async function saveDrafts(drafts: Draft[], to: { groupId: string; loreId: string; userId: string }, onLeft: (left: Draft[]) => void) {
  let left = readyDrafts(drafts);
  while (left.length) {
    await addMemory(to.groupId, to.loreId, to.userId, left[0]);
    left = left.slice(1);
    onLeft(left);
  }
}
