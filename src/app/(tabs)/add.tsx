import { Redirect } from 'expo-router';

// The center + tab only opens the /create sheet (see the tab bar button); this route is never shown.
export default function AddTab() {
  return <Redirect href="/create" />;
}
