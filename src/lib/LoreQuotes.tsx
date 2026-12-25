// The quotes attached to one event, for its page. Nothing at all when there are none.
import { View } from 'react-native';
import { Link } from 'expo-router';
import { Section } from './Card';
import { QuoteItem, useQuotes } from './QuotesView';
import { ui } from './ui';

export function LoreQuotes({ loreId }: { loreId: string }) {
  const { data } = useQuotes(loreId);
  if (!data?.quotes.length) return null;
  return (
    <Section title="Quotes">
      <View style={{ gap: 14 }}>
        {data.quotes.map((q) => <QuoteItem key={q.id} quote={q} members={data.members} />)}
        <Link href={`/quotes/new?lore=${loreId}&back=1`} style={[ui.link, { paddingVertical: 8 }]}>Add a quote</Link>
      </View>
    </Section>
  );
}
