import { describe, expect, it } from 'vitest';
import { ascendingSheetDetents, sheetOpenDetents } from '../src/components/sheet-detents';

describe('sheetOpenDetents', () => {
  it('keeps the previous formSheet heights for each modal route', () => {
    expect(sheetOpenDetents('/task/abc')).toEqual(['70%', '100%']);
    expect(sheetOpenDetents('/task-edit')).toEqual(['90%', '100%']);
    expect(sheetOpenDetents('/task-done')).toEqual(['50%', '100%']);
    expect(sheetOpenDetents('/event')).toEqual(['90%', '100%']);
    expect(sheetOpenDetents('/calendar-event')).toEqual(['75%', '100%']);
    expect(sheetOpenDetents('/capture')).toEqual(['75%', '100%']);
    expect(sheetOpenDetents('/check-in')).toEqual(['85%', '100%']);
    expect(sheetOpenDetents('/deadline-conflict')).toEqual(['75%', '100%']);
    expect(sheetOpenDetents('/weather-city')).toEqual(['75%', '100%']);
    expect(sheetOpenDetents('/goal-new')).toEqual(['90%', '100%']);
    expect(sheetOpenDetents('/plan/xyz')).toEqual(['90%', '100%']);
  });
});

describe('ascendingSheetDetents', () => {
  const tall = { sheetHeight: 800 };

  it('drops a content detent that would sit below a peek, including the short collapsed Quick Create body', () => {
    // Peek includes the home-indicator inset (24); the collapsed body does not, and is ~76 pt.
    expect(ascendingSheetDetents([88, 'content'], { ...tall, contentHeight: 76.190475 })).toEqual([88]);
    expect(ascendingSheetDetents([88, 'content'], { ...tall, contentHeight: 0 })).toEqual([88]);
    expect(ascendingSheetDetents([88, 'content'], tall)).toEqual([88]);
  });

  it('keeps a content detent above the peek, as a point height', () => {
    expect(ascendingSheetDetents([88, 'content'], { ...tall, contentHeight: 220 })).toEqual([88, 220]);
  });

  it('keeps modal percentage stacks in order, even before the window has a height', () => {
    expect(ascendingSheetDetents([0, '70%', '100%'], tall)).toEqual([0, '70%', '100%']);
    expect(ascendingSheetDetents([0, '70%', '100%'], { sheetHeight: 0 })).toEqual([0, '70%', '100%']);
  });

  it('drops a percentage that would resolve shorter than a fixed peek on a short screen', () => {
    expect(ascendingSheetDetents([200, '10%'], { sheetHeight: 800 })).toEqual([200]);
    expect(ascendingSheetDetents([200, '10%'], { sheetHeight: 3000 })).toEqual([200, '10%']);
  });

  it('dedupes equal heights and keeps the rest strictly ascending', () => {
    expect(ascendingSheetDetents([88, 88, 200], tall)).toEqual([88, 200]);
    expect(ascendingSheetDetents([50, 80, 80, 100], tall)).toEqual([50, 80, 100]);
  });
});
