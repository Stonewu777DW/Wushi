import { useEffect } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useActiveGroup } from '../../../lib/activeGroup';

// A group's page is Home with that group active; old /group/<id> links land there.
export default function GroupRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { setActive } = useActiveGroup();
  useEffect(() => setActive(id), [id, setActive]);
  return <Redirect href="/" />;
}
