import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { router } from 'expo-router';
import { HealthDetail } from './insights/health-detail';
import { InPlaceProvider, type From, type Place } from './insights/in-place';
import { InsightsPage, type ReadingKey } from './insights-page';
import { PAGE } from './pages';
import type { Stage } from './top/stage';
import { HealthSignals } from './profile/health-signals';
import { Group, NavRow } from './profile/parts';
import { flow, landing } from '@/design/motion';
import { Button } from '@/design/primitives';
import { presence } from '@/design/transitions';
import { healthNextStep } from '@/state/health-tab';
import { useStore } from '@/state/store';

/**
 * Health as a main page: the rings and every reading of Insights, then where the readings come from, so nothing about
 * health is more than one page away. The day is the one Home and the Timeline show. Sleep, HRV and resting heart rate
 * open here, in place of the list and under the same top: the number you tap grows into the headline.
 */
export const HealthPage = memo(function HealthPage({ stage, shown }: { stage: Stage; shown: boolean }) {
  // The rings draw when this nears 0, so each visit shows the draw once.
  const away = useDerivedValue(() => 1 - presence(stage.pos.get(), PAGE.health, stage.leap.get()));
  const step = useStore(healthNextStep);
  const at = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const [reading, setReading] = useState<{ which: ReadingKey; from: From | null } | null>(null);
  // Separate from `reading`, which stays until the page has shrunk back into its row.
  const [open, setOpen] = useState(false);
  const onReading = useCallback((which: ReadingKey, from: From | null) => { setReading({ which, from }); setOpen(true); scrollY.set(0); at.set(0); at.set(withSpring(1, flow.page)); }, [at, scrollY]);
  const gone = useCallback(() => setReading(null), []);
  const close = useCallback(() => {
    setOpen(false);
    at.set(withSpring(0, landing(flow.page), done => { if (done) scheduleOnRN(gone); }));
  }, [at, gone]);
  // Leaving Health puts the list back, so the tab always opens on it.
  useEffect(() => { if (!shown && reading) { const t = setTimeout(() => { at.set(0); setOpen(false); setReading(null); }, 350); return () => clearTimeout(t); } }, [shown, reading, at]);
  useEffect(() => {
    if (!open || !shown || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => sub.remove();
  }, [open, shown, close]);
  const list = useAnimatedStyle(() => ({ opacity: interpolate(at.get(), [0, 0.45], [1, 0], Extrapolation.CLAMP), transform: [{ translateY: -26 * at.get() }] }));
  const from = reading?.from ?? null;
  const place = useMemo<Place>(() => ({ stage, at, from, scrollY, onBack: close }), [stage, at, from, scrollY, close]);
  return (
    <View style={styles.root}>
      <Animated.View pointerEvents={open ? 'none' : 'auto'} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'} style={[styles.root, list]}>
        <InsightsPage stage={stage} pos={away} shown={shown} onReading={onReading} lead={step && <Button kind="quiet" label={step.label} onPress={() => router.push(step.href)} />}>
          <HealthSignals />
          <Group>
            <NavRow icon="pulse" title="Capacity and baselines" status="What your capacity is made of today" href="/health" />
          </Group>
        </InsightsPage>
      </Animated.View>
      {reading && (
        <View pointerEvents={open ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
          <InPlaceProvider value={place}><HealthDetail metric={reading.which} /></InPlaceProvider>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({ root: { flex: 1 } });
