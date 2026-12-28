// Tabs on top, one page per tab underneath. Tap a tab or swipe left/right between pages.
// Built on a paging ScrollView so swipe works on web (CSS scroll-snap) as well as native.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { Tap } from './Card';
import { Text } from './Text';
import { ui } from './ui';

export type Page = { key: string; label: string; render: () => ReactNode };

// fill: pages take the remaining screen height and scroll on their own (full-screen pager).
// Otherwise the pager is as tall as the page on show, so it can sit inside a scrolling screen.
export function Pager({ pages, initial, fill, onChange }: { pages: Page[]; initial?: string; fill?: boolean; onChange?: (key: string) => void }) {
  const scroller = useRef<ScrollViewInstance>(null);
  const tabBar = useRef<ScrollViewInstance>(null);
  const tabX = useRef<Record<string, number>>({});
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [key, setKey] = useState(initial);
  const index = Math.max(0, pages.findIndex((p) => p.key === key));
  const activeKey = pages[index]?.key;

  // Tabs come and go as leagues fill up or empty: keep the same page in view when its position moves.
  const layout = pages.map((p) => p.key).join();
  useEffect(() => {
    scroller.current?.scrollTo({ x: index * width, animated: false });
  }, [layout, width]); // eslint-disable-line react-hooks/exhaustive-deps

  function select(i: number) {
    const k = pages[i]?.key;
    if (!k || k === activeKey) return;
    setKey(k);
    onChange?.(k);
    // Keep the active tab in view, with the previous one peeking, when the tabs overflow.
    tabBar.current?.scrollTo({ x: Math.max(0, (tabX.current[pages[i - 1]?.key] ?? 0) - 16), animated: true });
  }

  function go(i: number) {
    select(i);
    scroller.current?.scrollTo({ x: i * width, animated: true });
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width === 0) return;
    select(Math.round(e.nativeEvent.contentOffset.x / width));
  }

  return (
    <View style={fill ? { flex: 1 } : undefined}>
      {/* One page needs no tabs. */}
      {pages.length > 1 && (
      <ScrollView ref={tabBar} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: fill ? 16 : 0, paddingVertical: fill ? 10 : 0 }}>
        {pages.map((p, i) => (
          <View key={p.key} onLayout={(e) => { tabX.current[p.key] = e.nativeEvent.layout.x; }}>
            <Tap onPress={() => go(i)} style={[ui.pill, i === index && ui.pillActive]} label={p.label}>
              <Text style={i === index ? ui.pillActiveText : { fontWeight: '700' }}>{p.label}</Text>
            </Tap>
          </View>
        ))}
      </ScrollView>
      )}
      <View style={fill ? { flex: 1 } : { marginTop: 14 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            style={fill ? { flex: 1 } : { height: heights[activeKey] }}
            contentContainerStyle={fill ? undefined : { alignItems: 'flex-start' }}
          >
            {pages.map((p) => (
              <View
                key={p.key}
                style={{ width }}
                onLayout={fill ? undefined : (e) => {
                  const h = e.nativeEvent.layout.height;
                  setHeights((old) => (old[p.key] === h ? old : { ...old, [p.key]: h }));
                }}
              >
                {p.render()}
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}
