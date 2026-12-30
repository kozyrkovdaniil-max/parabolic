/**
 * The screens a new person meets, on an empty store of their own (PAR-168): every main screen draws, with no
 * `undefined` or `NaN` in anything it says, and setup asks for nothing by itself.
 */
import { act, createElement, type ComponentType } from 'react';
import type { ReactTestInstance, ReactTestRenderer, ReactTestRendererJSON, ReactTestRendererNode } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { PARAMS } from './stubs';
import { flushFrames, withMounted, world } from './setup';
import { PAGE } from '../../src/components/pages';

/** The stand-in calendar says access is already given; a new phone has not been asked. */
async function neverAsked() {
  const { deviceCalendar } = await import('@/calendar/device-calendar');
  vi.spyOn(deviceCalendar, 'permission').mockResolvedValue('not_determined');
  return vi.spyOn(deviceCalendar, 'requestPermission');
}

/** A phone that is set up and holds nothing. */
async function emptyPhone(storage: 'encrypted' | 'memory' = 'encrypted') {
  const { useStore, App } = await world();
  useStore.setState(useStore.getInitialState(), true);
  useStore.setState({ onboarded: true, storage, dataLoaded: true });
  return { useStore, App };
}

/** Every piece of text on screen and every label read aloud. */
function words(node: ReactTestRendererNode | ReactTestRendererNode[] | null): string[] {
  if (node == null) return [];
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(words);
  const n = node as ReactTestRendererJSON;
  const said = ['accessibilityLabel', 'placeholder', 'title', 'label', 'detail', 'value', 'display'].flatMap(k => {
    const v = (n.props as Record<string, unknown>)[k];
    return typeof v === 'string' || typeof v === 'number' ? [String(v)] : [];
  });
  return [...said, ...words(n.children)];
}
const said = (tree: ReactTestRenderer) => words(tree.toJSON()).join(' ');

const labelled = (tree: ReactTestRenderer, label: string | RegExp) =>
  tree.root.findAll(n => typeof n.props.accessibilityLabel === 'string' && (typeof label === 'string' ? n.props.accessibilityLabel === label : label.test(n.props.accessibilityLabel)));
const press = async (node: ReactTestInstance | undefined) => { await act(async () => { (node!.props.onPress as () => void)(); }); };
const button = (tree: ReactTestRenderer, label: string) => tree.root.findAll(n => n.props.label === label && typeof n.props.onPress === 'function')[0]
  ?? labelled(tree, label).find(n => typeof n.props.onPress === 'function');

const screens: [string, () => Promise<{ default: ComponentType }>][] = [
  ['Next actions', () => import('@/app/feed')],
  ['Insights today', () => import('@/app/insights-today')],
  ['Objectives', () => import('@/app/objectives')],
  ['New goal', () => import('@/app/goal-new')],
  ['Goal', () => import('@/app/goal/[id]')],
  ['Search', () => import('@/app/search')],
  ['Capture', () => import('@/app/capture')],
  ['Voice', () => import('@/app/voice')],
  ['Settings', () => import('@/app/settings')],
  ['Your data', () => import('@/app/data')],
  ['Day review', () => import('@/app/day-review')],
  ['You', () => import('@/app/you')],
  ['Setup', () => import('@/app/onboarding')],
];

describe('the voice card on an empty phone', () => {
  it('draws and says nothing broken for a command with nothing to act on', async () => {
    await emptyPhone();
    const { VoiceCard } = await import('@/components/fab/voice-card');
    await withMounted(createElement(VoiceCard, { said: { text: 'move report to tomorrow at 15:00', lang: 'en', sure: true }, onClose() {} }), async tree => {
      await flushFrames();
      const text = said(tree);
      expect(text).toContain('No open tasks are planned for today.');
      expect(text).not.toMatch(/undefined|NaN|\[object/);
    });
  });
});

describe('every main screen on an empty phone', () => {
  it.each(screens)('%s draws and says nothing broken', async (_name, load) => {
    await emptyPhone();
    const { default: Screen } = await load();
    await withMounted(createElement(Screen), async tree => {
      await flushFrames();
      const text = said(tree);
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).not.toMatch(/undefined|NaN|\[object/);
    });
  });

  it('Home and the Timeline draw and say nothing broken', async () => {
    const { useStore, App } = await emptyPhone();
    await withMounted(createElement(App), async tree => {
      await flushFrames();
      await act(async () => { useStore.getState().requestPage(PAGE.timeline); });
      await flushFrames();
      expect(said(tree)).not.toMatch(/undefined|NaN|\[object/);
    });
  });
});

describe('the first task', () => {
  it('has one card on an empty Home, and it goes with the first task', async () => {
    const { useStore, App } = await emptyPhone();
    await neverAsked();
    await withMounted(createElement(App), async tree => {
      await flushFrames();
      expect(button(tree, 'Add your first task')).toBeDefined();
      expect(button(tree, 'Connect your calendar')).toBeDefined();
      await act(async () => {
        useStore.getState().addTask({
          id: 't', title: 'Water the plants', projectId: 'inbox', importance: 65, urgency: 40, estimateMin: 30, baseEstimateMin: 30, demand: 'medium', kind: 'deep',
          dependsOn: [], status: 'todo', firstStep: '', contribution: '', steps: [], skipCount: 0, createdAt: 0, updatedAt: 0,
        });
      });
      expect(button(tree, 'Add your first task')).toBeUndefined();
    });
  });

  it('leaves the line that says nothing is saved in place', async () => {
    const { App } = await emptyPhone('memory');
    await withMounted(createElement(App), async tree => {
      await flushFrames();
      expect(button(tree, 'Add your first task')).toBeDefined();
      expect(said(tree)).toContain('Nothing is being saved');
    });
  });

  it('can be written before any objective exists, and says so', async () => {
    await emptyPhone();
    const { default: Capture } = await import('@/app/capture');
    await withMounted(createElement(Capture), async tree => {
      const input = tree.root.findAll(n => n.props.accessibilityLabel === 'Task' && typeof n.props.onChangeText === 'function')[0]!;
      await act(async () => { (input.props.onChangeText as (t: string) => void)('Water the plants'); });
      await press(labelled(tree, /^Edit length/)[0]);
      expect(said(tree)).toContain('No objective');
    });
  });
});

describe('a goal before any objective', () => {
  it('asks for the objective first, then carries on with it chosen', async () => {
    const { useStore } = await emptyPhone();
    const { default: GoalNew } = await import('@/app/goal-new');
    await withMounted(createElement(GoalNew), async tree => {
      expect(said(tree)).toContain('Add an objective first');
      const name = tree.root.findAll(n => n.props.accessibilityLabel === 'Objective name' && typeof n.props.onChangeText === 'function')[0]!;
      await act(async () => { (name.props.onChangeText as (t: string) => void)('Writing'); });
      await press(button(tree, 'Add objective'));
      expect(useStore.getState().projects.map(p => p.name)).toEqual(['Writing']);
      expect(said(tree)).toContain('New goal');
      expect(tree.root.findAll(n => n.props.label === 'Writing' && n.props.on === true).length).toBeGreaterThan(0);
    });
  });

  it('keeps a goal’s own importance when the choice already shown is tapped', async () => {
    const { useStore } = await emptyPhone();
    useStore.getState().addProject('Writing');
    const id = useStore.getState().addMilestone({ title: 'Finish the book', doneWhen: 'It is sent', projectId: useStore.getState().projects[0]!.id, importance: 60 })!;
    const { default: GoalNew } = await import('@/app/goal-new');
    PARAMS.id = id;
    try {
      await withMounted(createElement(GoalNew), async tree => {
        const choice = tree.root.findAll(n => n.props.label === 'How much it matters' && typeof n.props.onChange === 'function')[0]!;
        await act(async () => { (choice.props.onChange as (k: string) => void)('a_lot'); });
        await press(button(tree, 'Save changes'));
        expect(useStore.getState().milestones[0]?.importance).toBe(60);
      });
    } finally { delete PARAMS.id; }
  });
});

describe('setup', () => {
  it('asks for nothing by itself, offers no demo, and skipping marks the phone set up', async () => {
    const { useStore } = await emptyPhone();
    useStore.setState({ onboarded: false });
    const ask = await neverAsked();
    const { default: Onboarding } = await import('@/app/onboarding');
    await withMounted(createElement(Onboarding), async tree => {
      const seen: string[] = [said(tree)];
      await press(button(tree, 'Get started'));
      for (let i = 0; i < 2; i++) { seen.push(said(tree)); await press(button(tree, 'Continue')); }
      seen.push(said(tree));
      await press(button(tree, 'Not now'));
      seen.push(said(tree));
      await press(button(tree, 'Skip setup'));
      seen.push(said(tree));
      expect(seen.join(' ')).not.toMatch(/demo|Holding|Exoplan|Delegate|feed is ready|See my feed/i);
      expect(button(tree, 'Go to Home')).toBeDefined();
    });
    expect(ask).not.toHaveBeenCalled();
    expect(useStore.getState().onboarded).toBe(true);
  });
});

describe('a refused undo', () => {
  it('stays on screen after the tap', async () => {
    const { useStore } = await emptyPhone();
    const { ToastHost } = await import('@/components/toast');
    await withMounted(createElement(ToastHost), async tree => {
      await act(async () => { useStore.getState().showToast('Added', () => useStore.getState().showToast('It stays.')); });
      await press(labelled(tree, 'Undo')[0]);
      expect(useStore.getState().toast?.message).toBe('It stays.');
    });
  });
});
