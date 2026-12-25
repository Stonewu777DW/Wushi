// Hall of Fame tags on an event: who and where it was about. Any member can tag; each tap saves.
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Tap } from './Card';
import { fetchBoards, useLoad } from './hall';
import type { Lore } from './klore';
import { supabase } from './supabase';
import { Text } from './Text';
import { colors, ui } from './ui';

export function LoreTags({ lore }: { lore: Pick<Lore, 'id' | 'group_id'> }) {
  const { id, group_id } = lore;
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { data, error, reload } = useLoad(
    useCallback(async () => {
      const [boards, tags] = await Promise.all([
        fetchBoards(group_id),
        supabase.from('lore_tags').select('entry_id').eq('lore_id', id).returns<{ entry_id: string }[]>(),
      ]);
      if (tags.error) throw tags.error;
      return { boards: boards.filter((b) => b.entries.length > 0), tagged: new Set(tags.data.map((t) => t.entry_id)) };
    }, [id, group_id]),
  );

  if (!data) return error ? <Text style={ui.error}>{error}</Text> : null;
  const { boards, tagged } = data;
  const entries = boards.flatMap((b) => b.entries);

  async function toggle(entryId: string) {
    setBusy(true);
    const { error } = tagged.has(entryId)
      ? await supabase.from('lore_tags').delete().eq('lore_id', id).eq('entry_id', entryId)
      : await supabase.from('lore_tags').insert({ lore_id: id, entry_id: entryId, group_id });
    setFailed(error?.message ?? null);
    await reload();
    setBusy(false);
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.wrap}>
        {!picking && entries.filter((e) => tagged.has(e.id)).map((e) => (
          <Tap key={e.id} href={`/hall/entry/${e.id}`} style={ui.pill}><Text>{e.name}</Text></Tap>
        ))}
        {!picking && (
          <Tap onPress={() => setPicking(true)} style={styles.add}>
            <Icon name="crown-outline" size={16} color={colors.accent} />
            <Text style={ui.link}>Tag</Text>
          </Tap>
        )}
      </View>
      {picking && (
        <>
          {entries.length === 0 && <Tap href="/hall"><Text style={ui.link}>Add someone to the Hall of Fame first</Text></Tap>}
          {boards.map((b) => (
            <View key={b.id} style={{ gap: 8 }}>
              <Text style={ui.muted}>{b.name}</Text>
              <View style={styles.wrap}>
                {b.entries.map((e) => {
                  const on = tagged.has(e.id);
                  return (
                    <Tap key={e.id} disabled={busy} onPress={() => toggle(e.id)} style={[ui.pill, on && ui.pillActive]}>
                      <Text style={on && ui.pillActiveText}>{e.name}</Text>
                    </Tap>
                  );
                })}
              </View>
            </View>
          ))}
          <Tap onPress={() => setPicking(false)} style={{ alignSelf: 'flex-start' }}><Text style={ui.link}>Done</Text></Tap>
        </>
      )}
      {failed && <Text style={ui.error}>{failed}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 6 },
});
