// Everyone's version of what happened, on a whole event (memoryId null) or on one memory.
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Text } from './Text';
import { messageOf, saveStory, type LorePage } from './lore';
import { SubmitButton } from './SubmitButton';
import { colors, placeholder, ui } from './ui';

export function Stories({ lore, memoryId, me, nameOf, onChanged }: {
  lore: LorePage;
  memoryId: string | null;
  me: string;
  nameOf: (id: string | null) => string;
  onChanged: () => Promise<void>;
}) {
  const stories = lore.stories.filter((s) => s.memory_id === memoryId);
  const mine = stories.find((s) => s.author_id === me);
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    try {
      await saveStory(lore, memoryId, mine, body);
      await onChanged();
      setWriting(false);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const write = () => {
    setBody(mine?.body ?? '');
    setError(null);
    setWriting(true);
  };

  return (
    <View style={{ gap: 16 }}>
      {stories.map((s) => (
        <View key={s.id} style={{ borderLeftWidth: 2, borderLeftColor: colors.accentLine, paddingLeft: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '800' }}>{s.author_id === me ? 'Your version' : `${nameOf(s.author_id)}'s version`}</Text>
            {s === mine && !writing && <Text accessibilityRole="button" onPress={write} style={[ui.link, { fontSize: 14 }]}>Edit</Text>}
          </View>
          <Text style={{ lineHeight: 24 }}>{s.body}</Text>
        </View>
      ))}
      {writing ? (
        <View style={{ gap: 10 }}>
          <TextInput style={[ui.input, { minHeight: 120, lineHeight: 23 }]} multiline autoFocus accessibilityLabel="Your version" placeholder="How you remember it" placeholderTextColor={placeholder} maxLength={2000} value={body} onChangeText={setBody} />
          {error && <Text style={ui.error}>{error}</Text>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <SubmitButton label="Cancel" variant="outline" style={{ flex: 1 }} onPress={async () => setWriting(false)} />
            <SubmitButton label={mine && !body.trim() ? 'Remove' : 'Save'} style={{ flex: 1 }} disabled={!mine && !body.trim()} onPress={save} />
          </View>
        </View>
      ) : !mine && (
        <Text accessibilityRole="button" onPress={write} style={ui.link}>{stories.length ? 'Tell your version' : 'Tell the story'}</Text>
      )}
    </View>
  );
}
