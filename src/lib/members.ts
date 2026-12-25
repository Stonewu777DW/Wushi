import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useActiveGroup } from './activeGroup';
import { supabase } from './supabase';

export type Member = { id: string; name: string; username: string; avatar_url: string | null; bio: string | null };

type Row = { nickname: string | null; profiles: { id: string; username: string; display_name: string | null; avatar_url: string | null; bio: string | null } };

// The active group's members, by the name the group uses: nickname, else display name, else username.
export async function fetchMembers(groupId: string): Promise<Member[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('nickname, profiles(id, username, display_name, avatar_url, bio)')
    .eq('group_id', groupId)
    .order('joined_at')
    .returns<Row[]>();
  if (error) throw error;
  return data.map(({ nickname, profiles: p }) => ({ id: p.id, username: p.username, avatar_url: p.avatar_url, bio: p.bio, name: nickname ?? p.display_name ?? p.username }));
}

// nameOf covers people who left the group: their lore stays, under "Someone".
export function useMembers() {
  const groupId = useActiveGroup().group?.id;
  const [members, setMembers] = useState<Member[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (groupId) fetchMembers(groupId).then(setMembers, () => setMembers([]));
    }, [groupId]),
  );
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? 'Someone';
  return { members, nameOf };
}
