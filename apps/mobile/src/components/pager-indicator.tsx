import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Icon } from '@/design/primitives';
import { home } from '@/design/home-tokens';
import { paper } from '@/design/paper-tokens';
import { haptic } from '@/design/motion';
import { LABS } from '@/state/labs';
import { Press } from './press';
import { FIRST_PAGE, PAGE } from './pages';

const TABS = [
  { page: PAGE.holding, name: 'Holding' }, { page: PAGE.home, name: 'Home' }, { page: PAGE.timeline, name: 'Day' }, { page: PAGE.health, name: 'Health' },
].filter(t => LABS || t.page !== PAGE.holding);
const PAD = 3;

/**
 * The main pages as named tabs, with search beside them. The thumb is a function of the pager position `pos`, so it
 * follows the finger and reverses exactly. On Holding co. (labs only) the round button asks Atlas instead of searching.
 */
export function PagerIndicator({ pos, page, bottom, onSearch, onAtlas, onPage }: {
  pos: SharedValue<number>; page: number; bottom: number; onSearch(): void; onAtlas(): void; onPage(n: number): void;
}) {
  const tabW = useSharedValue(0);
  const onLayout = (e: LayoutChangeEvent) => tabW.set((e.nativeEvent.layout.width - PAD * 2) / TABS.length);
  const thumb = useAnimatedStyle(() => ({
    width: tabW.get(),
    transform: [{ translateX: Math.max(0, Math.min(TABS.length - 1, pos.get() - FIRST_PAGE)) * tabW.get() }],
  }));
  const atlas = page === PAGE.holding;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <View style={styles.tabs} accessibilityRole="tablist" onLayout={onLayout}>
        <Animated.View pointerEvents="none" style={[styles.thumb, thumb]} />
        {TABS.map(t => <Tab key={t.page} name={t.name} at={t.page} on={t.page === page} pos={pos} onPage={onPage} />)}
      </View>
      <Press accessibilityRole="button" accessibilityLabel={atlas ? 'Ask Atlas' : 'Search'} accessibilityHint={atlas ? 'Opens Delegate' : undefined}
        onPress={() => { haptic.tap(); if (atlas) onAtlas(); else onSearch(); }} style={styles.round}>
        <Icon n={atlas ? 'spark' : 'search'} s={18} />
      </Press>
    </View>
  );
}

function Tab({ name, at, on, pos, onPage }: { name: string; at: number; on: boolean; pos: SharedValue<number>; onPage(n: number): void }) {
  const ink = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(pos.get() - at), [0, 1], [1, 0.6], Extrapolation.CLAMP) }));
  return (
    <Press accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: on }} hitSlop={PAD} onPress={() => { if (!on) onPage(at); }} style={styles.tab}>
      <Animated.Text numberOfLines={1} style={[styles.name, ink]}>{name}</Animated.Text>
    </Press>
  );
}

const H = 46;
const styles = StyleSheet.create({
  // Ends short of the plus button, which is level with it.
  wrap: { position: 'absolute', left: home.layout.sideInset, right: home.layout.sideInset + home.layout.fab + 12, flexDirection: 'row', gap: 8 },
  tabs: { flex: 1, maxWidth: 260, height: H, padding: PAD, borderRadius: 999, flexDirection: 'row', backgroundColor: paper.color.surfaceSolid },
  thumb: { position: 'absolute', left: PAD, top: PAD, bottom: PAD, borderRadius: 999, backgroundColor: paper.color.surfaceSelected },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  name: { color: paper.color.textPrimary, fontSize: 13, fontWeight: '700' },
  round: { width: H, height: H, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: paper.color.surfaceSolid },
});
