# apps/mobile: Expo app rules

Read the root `AGENTS.md` first. Its hard rules apply here.

## Expo changes every SDK: do not trust memory
This app is on **Expo SDK 58, React Native 0.88, Reanimated 4, Gesture Handler 3**. APIs have moved since most training data:
- Gestures use the v3 hook API (`usePanGesture`, `GestureDetector gesture={…}`); callbacks are `onActivate / onUpdate / onDeactivate`.
- Call JS from worklets with `scheduleOnRN` from `react-native-worklets`, not `runOnJS`.
- `StyleSheet.absoluteFillObject` is gone; use `StyleSheet.absoluteFill`. `ScrollView` refs are `ScrollViewInstance`.
- `BlurView` (expo-blur) needs a `BlurTargetView` ref plus `blurMethod` to really blur on Android; see `components/main-pager.tsx`.
- A View ref is typed `HostInstance` (from `react-native`), not `View`.
Before using any Expo/RN API, check the installed types in `node_modules` or the versioned docs at `https://docs.expo.dev/versions/v58.0.0/`.

## Structure
- Navigation: `/` is a pager (Home brief, Day timeline, Health) with named tabs, search and one shared FAB. The readiness ring opens Health, profile opens `/you`. `/feed`, `/focus/[id]`, `/task/[id]`, `/capture` are stacked on top.
- PAR-184 (30 Dec 2026): the Holding co. and Delegate demo screens were removed from the app. They are archived on `archive/labs-demo-screens`.
- The pager's pan fails on vertical movement; any nested gesture must fail on horizontal movement (`failOffsetX`) so the two never compete.
- `src/app/`: routes only (Expo Router). No exports other than the default component.
- `src/design/`: tokens, motion springs, primitives. Use them; no hard-coded colours or springs in screens.
- `src/state/store.ts`: every mutation is an action here. `src/state/engine.ts`: the only place the scheduler is called.
- `src/components/`: shared components.

## Commands
```bash
npx expo install <package>   # resolves SDK-compatible versions
npm run lint && npm run typecheck
npm run bundle:check         # Metro bundles for Android and iOS
```

## Rules
- `ios/` and `android/` are generated (Continuous Native Generation). Never edit them; use `app.json` and config plugins.
- After adding a native module, a new development build is required.
- Every interactive element: `accessibilityRole`, `accessibilityLabel`, ≥ 44 pt target.
- Motion: use `spring.*` from `src/design/motion.ts`; they all respect Reduce Motion.
