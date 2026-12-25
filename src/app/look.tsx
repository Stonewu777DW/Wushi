import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Tap } from '../lib/Card';
import { GroupIcon } from '../lib/GroupIcon';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { useSession } from '../lib/session';
import { pickSquarePhoto } from '../lib/squarePhoto';
import { supabase } from '../lib/supabase';
import { ACCENTS, applyAccent, COIN_STYLES, DEFAULT_THEME, type Accent, type GroupTheme } from '../lib/theme';
import type { Group } from '../lib/types';
import { colors, placeholder, ui } from '../lib/ui';
import { Coin } from '../lib/WuCoin';

const STYLE_NAMES = { classic: 'Classic', ring: 'Ring', solid: 'Solid' };

export default function LookScreen() {
  const { group, loading } = useActiveGroup();
  if (!group) return <View style={ui.screen}>{loading ? <ActivityIndicator color={colors.accent} /> : <Text style={ui.muted}>Join a group first.</Text>}</View>;
  return <LookEditor key={group.id} group={group} />;
}

type Draft = Pick<Group, 'name' | 'icon_url'> & { theme: GroupTheme };

// The stored form: tidy text, and only what differs from the default look.
function toRow({ name, icon_url, theme }: Draft) {
  const tidy = { ...theme, coinName: theme.coinName.trim() || DEFAULT_THEME.coinName, coinText: theme.coinText.trim() };
  const changed = Object.entries(tidy).filter(([key, value]) => value !== DEFAULT_THEME[key as keyof GroupTheme]);
  return { name: name.trim(), icon_url, theme: Object.fromEntries(changed) as Partial<GroupTheme> };
}

function LookEditor({ group }: { group: Group }) {
  const { reload } = useActiveGroup();
  const me = useSession().session!.user.id;
  const original: Draft = { name: group.name, icon_url: group.icon_url, theme: { ...DEFAULT_THEME, ...group.theme } };
  const [draft, setDraft] = useState(original);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const setTheme = (change: Partial<GroupTheme>) => setDraft((d) => ({ ...d, theme: { ...d.theme, ...change } }));
  const { accent } = draft.theme;

  // The whole app wears the draft color while this screen is open, and goes back to the saved one after.
  const savedAccent = useRef(original.theme.accent);
  savedAccent.current = original.theme.accent;
  useLayoutEffect(() => applyAccent(accent), [accent]);
  useEffect(() => () => applyAccent(savedAccent.current), []);

  const row = toRow(draft);
  const unchanged = JSON.stringify(row) === JSON.stringify(toRow(original));

  async function pickIcon() {
    setError(null);
    setUploading(true);
    try {
      const url = await pickSquarePhoto(me);
      if (url) setDraft((d) => ({ ...d, icon_url: url }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    const { error } = await supabase.from('groups').update(row).eq('id', group.id);
    if (error) return setError(error.message);
    await reload();
    router.navigate('/group');
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Preview draft={draft} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 28 }} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={styles.label}>Name and icon</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Tap onPress={pickIcon} label="Pick a group icon">
              <GroupIcon group={draft} size={50} />
              <View style={styles.camera}>
                {uploading ? <ActivityIndicator size={12} color={colors.onAccent} /> : <Icon name="camera" size={12} color={colors.onAccent} />}
              </View>
            </Tap>
            <TextInput style={[ui.input, { flex: 1, minWidth: 0 }]} accessibilityLabel="Group name" placeholderTextColor={placeholder} placeholder="Group name" maxLength={40}
              value={draft.name} onChangeText={(name) => setDraft((d) => ({ ...d, name }))} />
          </View>
          {draft.icon_url && (
            <Tap onPress={() => setDraft((d) => ({ ...d, icon_url: null }))}><Text style={ui.link}>Use the coin as icon</Text></Tap>
          )}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Color</Text>
          <View style={styles.swatches}>
            {(Object.keys(ACCENTS) as Accent[]).map((name) => (
              <View key={name} style={{ width: '20%', alignItems: 'center' }}>
                <Tap onPress={() => setTheme({ accent: name })} label={name === accent ? `${name}, selected` : name}
                  style={[styles.swatch, { borderColor: name === accent ? ACCENTS[name] : 'transparent' }]}>
                  <View style={[styles.swatchFill, { backgroundColor: ACCENTS[name] }]}>
                    {name === accent && <Icon name="check" size={22} color={colors.onAccent} />}
                  </View>
                </Tap>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Coin</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {COIN_STYLES.map((coinStyle) => {
              const on = coinStyle === draft.theme.coinStyle;
              return (
                <Tap key={coinStyle} onPress={() => setTheme({ coinStyle })} label={on ? `${STYLE_NAMES[coinStyle]}, selected` : STYLE_NAMES[coinStyle]}
                  style={[styles.coinOption, on && { borderColor: colors.accent, backgroundColor: colors.accentDim }]}>
                  <Coin theme={{ ...draft.theme, coinStyle }} size={64} />
                  <Text style={{ fontSize: 14, fontWeight: on ? '700' : '400' }}>{STYLE_NAMES[coinStyle]}</Text>
                </Tap>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={ui.muted}>On the coin</Text>
              <TextInput style={[ui.input, { minWidth: 0 }]} accessibilityLabel="Text on the coin" placeholderTextColor={placeholder} placeholder="ABC" maxLength={3}
                value={draft.theme.coinText} onChangeText={(coinText) => setTheme({ coinText })} />
            </View>
            <View style={{ flex: 2, gap: 6 }}>
              <Text style={ui.muted}>One is called a</Text>
              <TextInput style={[ui.input, { minWidth: 0 }]} accessibilityLabel="Coin name" placeholderTextColor={placeholder} placeholder={DEFAULT_THEME.coinName} maxLength={16}
                value={draft.theme.coinName} onChangeText={(coinName) => setTheme({ coinName })} />
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {error && <Text style={ui.error}>{error}</Text>}
        <SubmitButton label="Save for everyone" onPress={save} disabled={unchanged || uploading || !row.name} />
      </View>
    </View>
  );
}

// A slice of the app in the draft look, always in view above the controls.
function Preview({ draft }: { draft: Draft }) {
  return (
    <View style={styles.preview}>
      <View style={styles.previewBar}>
        <GroupIcon group={draft} size={30} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>{draft.name.trim() || 'Group name'}</Text>
        <Coin theme={draft.theme} size={22} />
        <Text style={ui.number}>1,240</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ alignItems: 'center', width: 40, alignSelf: 'stretch' }}>
          <Text style={[ui.number, { fontSize: 20 }]}>21</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>Dec</Text>
          <View style={{ flex: 1, width: 2, marginTop: 6, backgroundColor: colors.accentLine }} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 18, fontWeight: '800' }}>The big night</Text>
          <Text style={ui.muted}>Someone won it all</Text>
          <Text style={{ color: colors.accent, fontWeight: '700', marginTop: 4 }}>+1 {draft.theme.coinName.trim() || DEFAULT_THEME.coinName}</Text>
        </View>
        <Coin theme={draft.theme} size={84} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { padding: 16, gap: 14, borderBottomWidth: 1, borderColor: colors.border, backgroundImage: `linear-gradient(180deg, ${colors.bg} 30%, ${colors.accentDim} 100%)` },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: { gap: 12 },
  label: { fontSize: 18, fontWeight: '800' },
  camera: { position: 'absolute', right: -5, bottom: -5, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  swatch: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, padding: 4 },
  swatchFill: { flex: 1, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  coinOption: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  footer: { padding: 16, gap: 8, borderTopWidth: 1, borderColor: colors.border },
});
