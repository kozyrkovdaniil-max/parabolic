import { createContext, use, type ReactNode } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAGE_TOP } from '@/components/top/layout';
import { monthPush, type Stage } from '@/components/top/stage';
import { TopCover } from '@/components/top/top-cover';
import { Press } from '@/components/press';
import { home } from '@/design/home-tokens';
import { haptic } from '@/design/motion';
import { Icon } from '@/design/primitives';

/** The headline number of a reading, and the number in the row it grows out of. */
export const HEADLINE = { fontSize: 48, lineHeight: 56 } as const;
export const ROW_NUMBER = { fontSize: 17, lineHeight: 22 } as const;
/** Where the headline sits below the page's top: the way back is above it. */
const HEAD_TOP = 48;

/** A tapped number's place on screen, in points from the top left of the window. */
export interface From { x: number; y: number }

/** A reading shown inside Health, over its list. `at` runs from 0 (the list) to 1 (the reading). */
export interface Place {
  stage: Stage; at: SharedValue<number>; from: From | null;
  /** How far the reading is scrolled, so that the headline still finds its row on the way back. */
  scrollY: SharedValue<number>;
  onBack(): void;
}
const InPlace = createContext<Place | null>(null);
export const InPlaceProvider = InPlace;
export const useInPlace = () => use(InPlace);

/** The frame a reading's page takes when it opens inside Health: the way back, and its content under the shared top. */
export function InPlaceFrame({ place, children }: { place: Place; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { at, stage, scrollY } = place;
  const onScroll = useAnimatedScrollHandler(e => { scrollY.set(e.contentOffset.y); });
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: monthPush(stage) }] }));
  const back = useAnimatedStyle(() => ({ opacity: interpolate(at.get(), [0.35, 1], [0, 1], Extrapolation.CLAMP), transform: [{ translateX: -14 * (1 - at.get()) }] }));
  const top = insets.top + PAGE_TOP;
  return (
    <View style={styles.fill}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: top + 2, paddingBottom: 170 }}>
        <Animated.View style={[styles.body, body]}>
          <Animated.View style={back}>
            <Press accessibilityRole="button" accessibilityLabel="Back to Health" onPress={() => { haptic.tap(); place.onBack(); }} style={styles.back}>
              <Icon n="left" s={15} c="#A9D2FF" /><Text style={styles.backText}>Health</Text>
            </Press>
          </Animated.View>
          {children}
        </Animated.View>
      </Animated.ScrollView>
      <TopCover height={top} scrollY={scrollY} stage={stage} />
    </View>
  );
}

/** What stands under the headline: it rises in behind the growing number. */
export function Follows({ children }: { children: ReactNode }) {
  const place = useInPlace();
  return place ? <Follow at={place.at}>{children}</Follow> : <>{children}</>;
}
function Follow({ at, children }: { at: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(at.get(), [0.3, 1], [0, 1], Extrapolation.CLAMP), transform: [{ translateY: 34 * (1 - at.get()) }] }));
  return <Animated.View style={[styles.follow, style]}>{children}</Animated.View>;
}

/** The headline. Inside Health it is the number you tapped, grown: it starts at the row's place and size. */
export function Headline({ text, style }: { text: string; style: TextStyle }) {
  const place = useInPlace();
  return place ? <Grown text={text} style={style} place={place} /> : <Text style={style}>{text}</Text>;
}
function Grown({ text, style, place }: { text: string; style: TextStyle; place: Place }) {
  const insets = useSafeAreaInsets();
  const { at, from, scrollY } = place;
  const small = ROW_NUMBER.fontSize / HEADLINE.fontSize;
  const dx = from ? from.x - home.layout.sideInset : 0;
  // Both lines are centred on their own height, so line up the middles.
  const dy = from ? from.y + ROW_NUMBER.lineHeight / 2 - (HEADLINE.lineHeight * small) / 2 - (insets.top + PAGE_TOP + 2 + HEAD_TOP) : 40;
  const grow = useAnimatedStyle(() => {
    const p = at.get(), away = 1 - p;
    return { opacity: from ? Math.min(1, p * 12) : Math.min(1, p * 1.5), transform: [{ translateX: dx * away }, { translateY: (dy + scrollY.get()) * away }, { scale: small + (1 - small) * p }] };
  }, [dx, dy, from]);
  return <Animated.Text style={[style, styles.origin, grow]}>{text}</Animated.Text>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { paddingHorizontal: home.layout.sideInset, gap: 14 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 44, marginBottom: -10, alignSelf: 'flex-start', paddingRight: 16 },
  backText: { color: '#A9D2FF', fontSize: 15, fontWeight: '600' },
  follow: { gap: 22 },
  origin: { transformOrigin: 'left top', alignSelf: 'flex-start' },
});
