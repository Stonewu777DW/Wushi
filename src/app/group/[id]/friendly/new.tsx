import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Text } from '../../../../lib/Text';
import { router, useLocalSearchParams } from 'expo-router';
import { createBet, listBets, listMembers, MAX_LIVE_BETS, type Member } from '../../../../lib/friendlyBets';
import { useSession } from '../../../../lib/session';
import type { FriendlyBet } from '../../../../lib/types';
import { colors, placeholder, ui } from '../../../../lib/ui';
import { SubmitButton } from '../../../../lib/SubmitButton';

const DAY = 86_400_000;
// Quick picks for how long betting stays open; any whole number of days can be typed.
const DURATIONS = [
  { label: '1 day', days: '1' },
  { label: '1 week', days: '7' },
  { label: '1 month', days: '30' },
  { label: '1 year', days: '365' },
];
const SIGNIFICANCE: { label: string; value: FriendlyBet['significance'] }[] = [
  { label: 'Small', value: 'small' },
  { label: 'Medium', value: 'medium' },
  { label: 'Big', value: 'big' },
];

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[ui.pill, selected && ui.pillActive]}>
      <Text style={selected ? ui.pillActiveText : undefined}>{label}</Text>
    </Pressable>
  );
}

export default function NewFriendlyBet() {
  const { id: groupId } = useLocalSearchParams<{ id: string }>();
  const me = useSession().session!.user.id;
  const [members, setMembers] = useState<Member[]>([]);
  const [title, setTitle] = useState('');
  const [sideA, setSideA] = useState('Yes');
  const [sideB, setSideB] = useState('No');
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [days, setDays] = useState('7');
  const [appBanks, setAppBanks] = useState(false);
  const [significance, setSignificance] = useState<FriendlyBet['significance']>('small');
  const [error, setError] = useState<string | null>(null);
  const [liveBets, setLiveBets] = useState(0);

  useEffect(() => {
    listMembers(groupId).then((m) => setMembers(m.filter((x) => x.user_id !== me)));
    listBets(groupId).then((b) => setLiveBets(b.filter((x) => x.maker_id === me && x.status === 'open').length));
  }, [groupId, me]);

  async function submit() {
    setError(null);
    try {
      const bet = await createBet({
        groupId,
        title: title.trim(),
        sideA: sideA.trim(),
        sideB: sideB.trim(),
        subjectId,
        closesAt: new Date(Date.now() + Number(days) * DAY),
        significance,
        appBanks,
      });
      router.replace(`/group/${groupId}/friendly/${bet.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={[ui.screen, { flexGrow: 1 }]}>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="e.g. Will Mike shoot under 90 Saturday?"
        value={title} onChangeText={setTitle} maxLength={120} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={[ui.input, { flex: 1, minWidth: 0 }]} placeholderTextColor={placeholder} placeholder="Side A" value={sideA} onChangeText={setSideA} maxLength={30} />
        <TextInput style={[ui.input, { flex: 1, minWidth: 0 }]} placeholderTextColor={placeholder} placeholder="Side B" value={sideB} onChangeText={setSideB} maxLength={30} />
      </View>

      {/* With nobody else in the group, "No one" is the only answer, so skip the question. */}
      {members.length > 0 && (
        <>
          <Text>Who is it about?</Text>
          <Text style={ui.muted}>They won't see it till it's over.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="No one" selected={subjectId === null} onPress={() => setSubjectId(null)} />
            {members.map((m) => (
              <Chip key={m.user_id} label={m.name} selected={subjectId === m.user_id} onPress={() => setSubjectId(m.user_id)} />
            ))}
          </View>
        </>
      )}

      <Text>Betting closes in</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {DURATIONS.map((d) => (
          <Chip key={d.label} label={d.label} selected={d.days === days} onPress={() => setDays(d.days)} />
        ))}
      </View>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Or type days, e.g. 3" keyboardType="number-pad"
        value={days} onChangeText={(t) => setDays(t.replace(/\D/g, ''))} maxLength={3} />

      <Text>How big a deal is it?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SIGNIFICANCE.map((x) => (
          <Chip key={x.value} label={x.label} selected={x.value === significance} onPress={() => setSignificance(x.value)} />
        ))}
      </View>
      <Text style={ui.muted}>Bigger and longer = higher stakes, bigger bonus.</Text>

      <Text>Who backs the bet?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="I do" selected={!appBanks} onPress={() => setAppBanks(false)} />
        <Chip label="The app" selected={appBanks} onPress={() => setAppBanks(true)} />
      </View>
      <Text style={ui.muted}>
        {appBanks
          ? "No risk. Bonus if 40%+ bet wrong."
          : 'Bonus if 40%+ bet wrong. You pay if 80%+ bet right.'}
      </Text>

      <Text style={liveBets >= MAX_LIVE_BETS ? ui.error : ui.muted}>
        {liveBets >= MAX_LIVE_BETS
          ? `You have ${MAX_LIVE_BETS} live bets. Close one first.`
          : `Live bets: ${liveBets} of ${MAX_LIVE_BETS}`}
      </Text>
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Post line" disabled={!title.trim() || !(Number(days) > 0) || liveBets >= MAX_LIVE_BETS} onPress={submit} />
    </ScrollView>
  );
}
