// Nominating for one award: a member, or anyone and anything by name, with proof from that year's timeline.
import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { coverOf, fetchProof, nominate, photosOf, type ProofLore } from './awards';
import { NomineePicture } from './AwardNominee';
import { Tap } from './Card';
import { formatDates, type SeasonAward } from './klore';
import type { Member } from './members';
import { SubmitButton } from './SubmitButton';
import { Text } from './Text';
import { colors, placeholder, ui } from './ui';

export function AwardNominateForm({ award, members, onDone, onCancel }: { award: SeasonAward; members: Member[]; onDone: () => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const [proof, setProof] = useState<ProofLore | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [choices, setChoices] = useState<ProofLore[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchProof(award.group_id, award.year).then(setChoices, (e) => setError(e.message));
  }, [award.group_id, award.year]);

  // Typing a member's name counts as picking them, so they can't vote for themselves.
  const member = members.find((m) => m.name.toLowerCase() === name.trim().toLowerCase());

  // The lore is often the nominee itself ("Core Memory of the Year"), so it fills an empty name.
  function pickProof(lore: ProofLore) {
    if (!name.trim() || name === proof?.title) setName(lore.title);
    setProof(proof?.id === lore.id ? null : lore);
    setPhotoId(null);
  }

  const photos = proof ? photosOf(proof) : [];
  const shown = photoId ?? (proof && coverOf(proof)?.id);

  async function submit() {
    setError(null);
    try {
      await nominate({ award_id: award.id, group_id: award.group_id, name: member?.name ?? name.trim(), member_id: member?.id ?? null, lore_id: proof?.id ?? null, photo_id: photoId, why: why.trim() || null });
      await onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <View style={[ui.card, { gap: 12 }]}>
      <Text style={{ fontWeight: '700' }}>Who or what?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {members.map((m) => (
          <Tap key={m.id} onPress={() => setName(m.name)} style={[ui.pill, m === member && ui.pillActive]}>
            <Text style={m === member ? ui.pillActiveText : undefined}>{m.name}</Text>
          </Tap>
        ))}
      </View>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Or type a name" value={name} onChangeText={setName} maxLength={60} />

      <Text style={{ fontWeight: '700' }}>Proof from the timeline</Text>
      {choices?.length === 0 && <Text style={ui.muted}>No lore from {award.year} yet. You can nominate without it.</Text>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {choices?.map((l) => (
          <Tap key={l.id} onPress={() => pickProof(l)} label={`Proof: ${l.title}`} style={{ width: 116, gap: 4 }}>
            <View style={{ borderRadius: 12, borderWidth: 2, padding: 2, borderColor: l.id === proof?.id ? colors.accent : 'transparent' }}>
              <NomineePicture photo={coverOf(l)} name={l.title} style={{ aspectRatio: 4 / 3, borderRadius: 8 }} />
            </View>
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600' }}>{l.title}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{formatDates(l)}</Text>
          </Tap>
        ))}
      </ScrollView>
      {photos.length > 1 && (
        <>
          <Text style={{ fontWeight: '700' }}>Which photo?</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
            {photos.map((p, i) => (
              <Tap key={p.id} onPress={() => setPhotoId(p.id)} label={`Photo ${i + 1}`} style={{ borderRadius: 10, borderWidth: 2, padding: 2, borderColor: p.id === shown ? colors.accent : 'transparent' }}>
                <NomineePicture photo={p} name={proof!.title} style={{ width: 72, height: 54, borderRadius: 6 }} />
              </Tap>
            ))}
          </ScrollView>
        </>
      )}

      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Why? (optional)" value={why} onChangeText={setWhy} maxLength={140} />
      {error && <Text style={ui.error}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tap onPress={onCancel} style={[ui.buttonOutline, { flex: 1, borderColor: colors.border }]}>
          <Text style={{ fontWeight: '700' }}>Cancel</Text>
        </Tap>
        <SubmitButton label="Nominate" onPress={submit} disabled={!name.trim()} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
