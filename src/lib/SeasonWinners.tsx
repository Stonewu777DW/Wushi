// Past award winners for the Hall of Fame tab. Loads itself for the active group and shows nothing until a season is revealed.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { useActiveGroup } from './activeGroup';
import { fetchWins, pictureOf, revealSeen, type Win } from './awards';
import { NomineePicture } from './AwardNominee';
import { Tap } from './Card';
import { useMembers } from './members';
import { useSession } from './session';
import { Text } from './Text';
import { colors, ui } from './ui';

type Year = { year: number; wins: Win[]; seen: boolean };

async function load(groupId: string, userId: string): Promise<Year[]> {
  const wins = await fetchWins(groupId);
  const years = [...new Set(wins.map((w) => w.year))];
  // Only the newest season can still be a surprise.
  const newestSeen = years.length > 0 && (await revealSeen(userId, { group_id: groupId, year: years[0] }));
  return years.map((year, i) => ({ year, wins: wins.filter((w) => w.year === year), seen: i > 0 || newestSeen }));
}

export function SeasonWinners() {
  const groupId = useActiveGroup().group?.id;
  const me = useSession().session!.user.id;
  const { members } = useMembers();
  const [years, setYears] = useState<Year[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      if (groupId) {
        load(groupId, me).then(
          (y) => { if (live) { setYears(y); setError(null); } },
          (e) => { if (live) { setYears([]); setError(e.message); } },
        );
      }
      return () => {
        live = false;
      };
    }, [groupId, me]),
  );

  if (error) return <Text style={ui.error}>{error}</Text>;
  if (!years.length) return null;
  return (
    <View style={{ gap: 16 }}>
      <Text style={ui.heading}>Award winners</Text>
      {years.map(({ year, wins, seen }) => (
        <View key={year} style={{ gap: 10 }}>
          <Tap href={`/awards/${year}`} label={seen ? `${year} awards` : `Watch the ${year} reveal`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '700' }}>{seen ? year : `${year} winners are in`}</Text>
            {seen ? <Icon name="chevron-right" size={22} color={colors.muted} /> : <Text style={ui.link}>Watch the reveal</Text>}
          </Tap>
          {seen && wins.map((w) => (
            <Tap key={w.id} href={`/awards/${year}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <NomineePicture photo={pictureOf(w.winner)} member={members.find((m) => m.id === w.winner.member_id)} name={w.winner.name} style={{ width: 72, height: 54, borderRadius: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700' }}>{w.winner.name}</Text>
                <Text style={ui.muted}>{w.name}</Text>
              </View>
            </Tap>
          ))}
        </View>
      ))}
    </View>
  );
}
