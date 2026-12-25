// Pieces shared by the Hall of Fame screens.
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { Avatar } from './Avatar';
import { Tap } from './Card';
import type { Entry } from './hall';
import { useMediaUrl } from './media';
import type { Member } from './members';
import { Text } from './Text';
import { colors, ui } from './ui';

// An entry's own photo, else the member's profile picture.
export function useEntryPicture(entry: Entry, members: Member[]) {
  const photo = useMediaUrl(entry.photo?.thumb_path ?? entry.photo?.path);
  return photo ?? (entry.photo ? null : members.find((m) => m.id === entry.member_id)?.avatar_url ?? null);
}

export function EntryRow({ entry, members, rank, right, onPress }: { entry: Entry; members: Member[]; rank?: number; right?: ReactNode; onPress?: () => void }) {
  const url = useEntryPicture(entry, members);
  return (
    <View style={styles.row}>
      <Tap href={onPress ? undefined : `/hall/entry/${entry.id}`} onPress={onPress} label={entry.name} style={styles.rowMain}>
        {rank !== undefined && <Text style={[ui.number, styles.rank]}>{rank}</Text>}
        <Avatar url={url} name={entry.name} size={44} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontWeight: '700' }}>{entry.name}</Text>
          {entry.why && <Text numberOfLines={1} style={ui.muted}>{entry.why}</Text>}
        </View>
      </Tap>
      {right}
    </View>
  );
}

// The big picture for first place and for an entry's own page. With no picture, the name's first letter fills it.
export function Portrait({ entry, members, height, children }: { entry: Entry; members: Member[]; height: number; children: ReactNode }) {
  const url = useEntryPicture(entry, members);
  return (
    <View style={[styles.portrait, { height }]}>
      {url ? (
        <Image source={{ uri: url }} resizeMode="cover" style={StyleSheet.absoluteFill} />
      ) : (
        <Text aria-hidden style={[styles.letter, { fontSize: height * 1.15, lineHeight: height * 1.15 }]}>{entry.name.charAt(0).toUpperCase()}</Text>
      )}
      <View style={styles.shade} />
      <View style={{ padding: 16, gap: 2 }}>{children}</View>
    </View>
  );
}

export function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <View style={[ui.screen, { alignItems: 'center', paddingTop: 48 }]}>
      {error ? (
        <>
          <Text style={ui.error}>{error}</Text>
          <Tap onPress={retry}><Text style={ui.link}>Try again</Text></Tap>
        </>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rank: { width: 20, fontSize: 20, color: colors.muted, textAlign: 'center' },
  portrait: { justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: colors.raised },
  letter: { position: 'absolute', right: 12, top: 0, fontWeight: '900', color: colors.accentLine },
  shade: { ...StyleSheet.absoluteFill, backgroundImage: `linear-gradient(180deg, transparent 35%, ${colors.bg} 100%)` },
});
