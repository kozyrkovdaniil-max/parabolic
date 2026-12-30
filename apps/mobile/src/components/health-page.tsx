import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { router } from 'expo-router';
import { GlowBackground } from './home/glow-background';
import { InsightsPage } from './insights-page';
import { PAGE } from './pages';
import { HealthSignals } from './profile/health-signals';
import { Group, NavRow } from './profile/parts';
import { Button } from '@/design/primitives';
import { paper } from '@/design/paper-tokens';
import { healthNextStep } from '@/state/health-tab';
import { useStore } from '@/state/store';

/**
 * Health as a main page: the rings, the week and every reading of Insights, then where the readings come from, so
 * nothing about health is more than one page away. The day is the one Home and the Timeline show.
 */
export const HealthPage = memo(function HealthPage({ pager, shown }: { pager: SharedValue<number>; shown: boolean }) {
  // The rings draw when this nears 0, so each visit shows the draw once.
  const away = useDerivedValue(() => Math.min(1, Math.abs(pager.get() - PAGE.health)));
  const step = useStore(healthNextStep);
  return (
    <View style={styles.root}>
      <GlowBackground pager={pager} pagerIndex={PAGE.health} />
      <InsightsPage pos={away} shown={shown} lead={step && <Button label={step.label} icon={step.icon} onPress={() => router.push(step.href)} />}>
        <HealthSignals />
        <Group>
          <NavRow icon="pulse" title="Capacity and baselines" status="What your capacity is made of today" href="/health" />
        </Group>
      </InsightsPage>
    </View>
  );
});

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: paper.color.bg } });
