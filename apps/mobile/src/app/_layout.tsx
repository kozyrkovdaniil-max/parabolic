import { useEffect } from 'react';
import { View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetProvider } from '@swmansion/react-native-bottom-sheet';
import { StorageBlocked } from '@/components/storage-blocked';
import { ToastHost } from '@/components/toast';
import { paper } from '@/design/paper-tokens';

import { useOrientationPolicy } from '@/design/orientation';
import { stackAnimation } from '@/design/transitions';
import { useDeviceClock, useForegroundMark } from '@/state/clock';
import { clockMs, endStartup, record } from '@/state/marks';
import { installDemo } from '@/state/demo';
import { LABS } from '@/state/labs';
import { useStore } from '@/state/store';
import { useRecordEstimateDay } from '@/state/estimate-days';
import { useStorage } from '@/storage/use-storage';
import { useCalendarSync } from '@/calendar/use-calendar-sync';
import { useHealthSync } from '@/health/use-health-sync';

// Demo data exists only in a labs build. The condition is written out so Metro drops the `require`, and the fixtures with it.
if (process.env.EXPO_PUBLIC_PARABOLIC_LABS === '1') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  installDemo((require('@/state/demo-world') as typeof import('@/state/demo-world')).demoWorldSource);
}

/** When this file was first run: the start of the app's own code, for the start-up marks (PAR-143). */
const jsStart = clockMs();

// Held until saved data has loaded (see useStorage).
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Modal routes used to be native form sheets; the snap points now live on `Sheet` (Software Mansion). */
const sheetModal = { presentation: 'transparentModal' as const, animation: 'none' as const, gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } };

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: paper.color.bg, card: paper.color.bg, text: paper.color.textPrimary, border: paper.color.surfaceChip, primary: paper.color.accentCobalt },
};

/** Milliseconds from the process starting to the app's code starting, when React Native reports it. */
function nativeStartMs(): number | null {
  const t = (performance as { rnStartupTiming?: { startTime?: number | null; executeJavaScriptBundleEntryPointStart?: number | null } }).rnStartupTiming;
  return t?.startTime != null && t.executeJavaScriptBundleEntryPointStart != null ? t.executeJavaScriptBundleEntryPointStart - t.startTime : null;
}

/** Keeps the daily estimate record. Its own component, so the root does not re-render on every engine change. */
function RecordEstimateDay() {
  useRecordEstimateDay();
  return null;
}

export default function RootLayout() {
  useForegroundMark();
  useStorage();
  useCalendarSync();
  useHealthSync();
  useDeviceClock();
  useOrientationPolicy(false); // portrait until the Week view asks otherwise (see MainPager)
  const loading = useStore(s => s.storage === 'loading');
  const blocked = useStore(s => s.storage === 'blocked');
  useEffect(() => {
    if (loading) return;
    void SplashScreen.hideAsync().catch(() => undefined);
    record('start.storage', clockMs() - jsStart);
    // Two frames on, the first screen has been drawn.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
      record('start.first_screen', clockMs() - jsStart);
      const native = nativeStartMs();
      if (native != null) record('start.native', native);
      endStartup();
    }));
    return () => cancelAnimationFrame(frame);
  }, [loading]);
  if (loading) return <View style={{ flex: 1, backgroundColor: paper.color.bg }} />;
  // No route is mounted, so nothing can read the empty store or lead to setup.
  if (blocked) return <><StatusBar style="light" /><StorageBlocked /></>;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: paper.color.bg }}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <RecordEstimateDay />
        <BottomSheetProvider>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: paper.color.bg } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="feed" />
          {/* A build without labs has no files for these (see metro.config.js), so it must not name them. */}
          {LABS && <Stack.Screen name="delegate" />}
          {LABS && <Stack.Screen name="holding/decision/[id]" options={sheetModal} />}
          {LABS && <Stack.Screen name="holding/mission/[id]" />}
          {LABS && <Stack.Screen name="holding/agent/[id]" />}
          {LABS && <Stack.Screen name="holding/permissions/[id]" />}
          {LABS && <Stack.Screen name="holding/org" />}
          {LABS && <Stack.Screen name="holding/shipped" />}
          {LABS && <Stack.Screen name="delegate-brief" options={sheetModal} />}
          <Stack.Screen name="search" options={{ animation: stackAnimation.search }} />
          <Stack.Screen name="insights" options={{ animation: 'none' }} />
          <Stack.Screen name="insights-today" />
          <Stack.Screen name="insight/[metric]" />
          <Stack.Screen name="insight/estimate-check" />
          <Stack.Screen name="insight/night" />
          <Stack.Screen name="insight/links/index" />
          <Stack.Screen name="insight/links/[id]" />
          <Stack.Screen name="you" />
          <Stack.Screen name="health" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="calendars" />
          <Stack.Screen name="data" />
          <Stack.Screen name="voice" />
          <Stack.Screen name="developer" />
          <Stack.Screen name="health-connect" />
          <Stack.Screen name="objectives" />
          <Stack.Screen name="goal/[id]" />
          <Stack.Screen name="assistant" />
          <Stack.Screen name="goal-new" options={sheetModal} />
          <Stack.Screen name="plan/[id]" options={sheetModal} />
          <Stack.Screen name="deadline-conflict" options={sheetModal} />
          <Stack.Screen name="task-done" options={sheetModal} />
          <Stack.Screen name="day-review" options={sheetModal} />
          <Stack.Screen name="focus/[id]" options={{ presentation: 'transparentModal', animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
          <Stack.Screen name="task/[id]" options={sheetModal} />
          <Stack.Screen name="task-edit" options={sheetModal} />
          <Stack.Screen name="weather-city" options={sheetModal} />
          <Stack.Screen name="check-in" options={sheetModal} />
          <Stack.Screen name="calendar-event" options={sheetModal} />
          <Stack.Screen name="event" options={sheetModal} />
          <Stack.Screen name="capture" options={sheetModal} />
        </Stack>
        </BottomSheetProvider>
        <ToastHost />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
