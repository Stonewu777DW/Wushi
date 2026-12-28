import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useActiveGroup } from './activeGroup';
import { supabase } from './supabase';

export type Member = { id: string; name: string; username: string; avatar_url: string | null; bio: string | null };

// What lore needs to show someone. Every Member is one.
export type Person = Pick<Member, 'id' | 'name' | 'avatar_url'>;

type Row = { nickname: string | null; avatar_url: string | null; bio: string | null; profiles: { id: string; username: string; display_name: string | null; avatar_url: string | null; bio: string | null } };

// Who is in the group now, for pickers, lists and counts. As their profile in this group says; what they left empty there comes from the main one.
export async function fetchMembers(groupId: string): Promise<Member[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('nickname, avatar_url, bio, profiles(id, username, display_name, avatar_url, bio)')
    .eq('group_id', groupId)
    .order('joined_at')
    .returns<Row[]>();
  if (error) throw error;
  return data.map(({ nickname, avatar_url, bio, profiles: p }) => ({
    id: p.id, username: p.username, name: nickname ?? p.display_name ?? p.username, avatar_url: avatar_url ?? p.avatar_url, bio: bio ?? p.bio,
  }));
}

// Everyone who is or was in the group, for the names and pictures on old lore. Never offer these in a picker.
export async function fetchPeople(groupId: string): Promise<Person[]> {
  const { data, error } = await supabase.rpc('group_people', { g: groupId });
  if (error) throw error;
  return data as Person[];
}

export const fetchNames = async (groupId: string) => new Map((await fetchPeople(groupId)).map((p) => [p.id, p.name]));

// members: in the group now. people, nameOf: also those who left, because their lore stays.
export function useMembers() {
  const groupId = useActiveGroup().group?.id;
  const [members, setMembers] = useState<Member[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!groupId) return;
      fetchMembers(groupId).then(setMembers, () => setMembers([]));
      fetchPeople(groupId).then(setPeople, () => setPeople([]));
    }, [groupId]),
  );
  const nameOf = (id: string | null) => people.find((m) => m.id === id)?.name ?? 'Someone';
  return { members, people, nameOf };
}
