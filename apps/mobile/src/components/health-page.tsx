import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';
import { router } from 'expo-router';
import { InsightsPage } from './insights-page';
import { PAGE } from './pages';
import type { Stage } from './top/stage';
import { HealthSignals } from './profile/health-signals';
import { Group, NavRow } from './profile/parts';
import { Button } from '@/design/primitives';
import { presence } from '@/design/transitions';
import { healthNextStep } from '@/state/health-tab';
import { useStore } from '@/state/store';

/**
 * Health as a main page: the rings and every reading of Insights, then where the readings come from, so
 * nothing about health is more than one page away. The day is the one Home and the Timeline show.
 */
export const HealthPage = memo(function HealthPage({ stage, shown }: { stage: Stage; shown: boolean }) {
  // The rings draw when this nears 0, so each visit shows the draw once.
  const away = useDerivedValue(() => 1 - presence(stage.pos.get(), PAGE.health, stage.leap.get()));
  const step = useStore(healthNextStep);
  return (
    <View style={styles.root}>
      <InsightsPage stage={stage} pos={away} shown={shown} lead={step && <Button kind="quiet" label={step.label} onPress={() => router.push(step.href)} />}>
        <HealthSignals />
        <Group>
          <NavRow icon="pulse" title="Capacity and baselines" status="What your capacity is made of today" href="/health" />
        </Group>
      </InsightsPage>
    </View>
  );
});

const styles = StyleSheet.create({ root: { flex: 1 } });
