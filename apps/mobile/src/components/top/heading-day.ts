import { useCallback, useState } from 'react';
import { useAnimatedReaction, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useShallow } from 'zustand/react/shallow';
import type { Instant } from '@parabolic/shared';
import { useStore } from '@/state/store';

/** The day the top names: the picked one, or, while the Timeline slides, the one it is heading for. */
export function useHeadingDay(heading: SharedValue<Instant>): Instant {
  const { selected, byDay } = useStore(useShallow(s => ({ selected: s.selectedDay, byDay: s.timelineView === 'day' })));
  const [head, setHead] = useState({ day: selected, from: selected });
  const from = useCallback((d: Instant) => setHead({ day: d, from: useStore.getState().selectedDay }), []);
  useAnimatedReaction(() => heading.get(), (h, prev) => { if (prev != null && h !== prev) scheduleOnRN(from, h); });
  return byDay && head.from === selected ? head.day : selected;
}
