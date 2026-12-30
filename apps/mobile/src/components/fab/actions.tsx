/**
 * What the plus button offers, for the native button (`voice-fab.tsx`) and the web one. No Skia in here.
 */
import { useCallback, useMemo } from 'react';
import { router } from 'expo-router';
import { openFocus, type Point } from '@/components/focus/open';
import { PAGE } from '@/components/pages';
import { home } from '@/design/home-tokens';
import { requestQuickCreate } from '@/state/create-focus';
import { useTopTask } from '@/state/engine';
import { useStore } from '@/state/store';
import { DICTATION_PROBLEM } from '@/voice/dictation';
import { asr } from '../../../modules/parabolic-asr/src';

export interface FabAction {
  key: 'event' | 'focus' | 'next';
  title: string;
  subtitle: string;
  icon: string;
  /** `at` is where the finger was; Focus opens from it. */
  run(at?: Point): void;
}

/** Landscape keeps the button nearer the corner: its distance from the right and bottom edges. */
export interface FabInset { right: number; bottom: number }

/** LiquidFab's insets. It puts the button's centre 46 from the right and 56 from the bottom; this levels it with the page pill. */
export function fabPlace(inset?: FabInset) {
  const half = home.layout.fab / 2;
  return inset
    ? { rightInset: inset.right + half - 46, bottomInset: inset.bottom + half - 56 }
    : { rightInset: 0, bottomInset: home.layout.fabBottom + half - 56 };
}

const create = (kind: 'task' | 'event') => {
  useStore.getState().requestPage(PAGE.timeline);
  requestQuickCreate(kind);
};

export function useFabActions() {
  // Only the top task's id and title, so a clock tick or unrelated plan change renders nothing.
  const top = useTopTask();
  // Bottom first: the most-used action sits nearest the thumb.
  const items = useMemo<FabAction[]>(() => [
    { key: 'event', title: 'Add an event', subtitle: 'Fixed in your plan', icon: 'calendar', run: () => create('event') },
    {
      key: 'focus', title: 'Start focus', subtitle: top ? top.title : 'Nothing ranked right now', icon: 'play',
      run: at => (top ? openFocus(top.id, at) : router.push('/feed')),
    },
    { key: 'next', title: 'Next actions', subtitle: 'Ranked for your energy', icon: 'layers', run: () => router.push('/feed') },
  ], [top]);
  const addTask = useCallback(() => create('task'), []);
  // The Voice screen offers the pack; where the module cannot run there is nothing to offer, only typing.
  const onNoVoice = useCallback(() => {
    if (asr?.isSupported()) { useStore.getState().showToast(DICTATION_PROBLEM.no_pack); router.push('/voice'); return; }
    router.push('/capture');
    useStore.getState().showToast('Talking isn’t available in this version. Type it instead.');
  }, []);
  return { items, addTask, onNoVoice };
}
