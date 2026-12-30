/** Runnable demo with a scripted voice and reply. Replace the marked parts with your recorder and agent. */
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { LiquidFab, type FabChange } from './liquid-fab';

const SCRIPT = 'Remind me to call Marco tomorrow at ten, and move deep work to the afternoon.'.split(' ');
const CHANGES: FabChange[] = [
  { key: 'a', title: 'Call Marco', subtitle: 'Task · Tomorrow, 10:00', tag: 'New', icon: <Text style={{ color: '#CEDBEE' }}>✓</Text> },
  { key: 'b', title: 'Deep work → afternoon', subtitle: '14:00–16:00 · no conflicts', tag: 'Move', icon: <Text style={{ color: '#CEDBEE' }}>⇄</Text> },
];
const icon = (t: string) => <Text style={{ color: '#F7FAFF', fontSize: 17 }}>{t}</Text>;
const ITEMS = [
  { key: 'event', title: 'Add an event', subtitle: 'Fixed in your plan', icon: icon('▦') },
  { key: 'focus', title: 'Start focus', subtitle: 'Nothing ranked right now', icon: icon('▶') },
  { key: 'next', title: 'Next actions', subtitle: 'Ranked for your energy', icon: icon('≋') },
];

export default function LiquidFabDemo() {
  const level = useSharedValue(0);
  const [transcript, setTranscript] = useState('');
  const [changes, setChanges] = useState<FabChange[] | null>(null);
  const [log, setLog] = useState('');
  const timers = useRef<ReturnType<typeof setInterval>[]>([]);
  const stop = () => { timers.current.forEach(clearInterval); timers.current = []; level.set(withTiming(0)); };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <LiquidFab
        items={ITEMS} level={level} transcript={transcript} changes={changes} bottomInset={0}
        onAdd={() => setLog('add')} onSelect={setLog}
        onTalkStart={() => {
          stop(); setTranscript(''); setChanges(null); setLog('talking');
          // TODO: start your recorder. Set `level` from its metering: level.set(clamp((dB + 50) / 50))
          let i = 0, t = 0;
          timers.current = [
            setInterval(() => { i++; if (i <= SCRIPT.length) setTranscript(SCRIPT.slice(0, i).join(' ')); }, 260),
            setInterval(() => { t += 50; level.set(i < SCRIPT.length ? 0.28 + 0.25 * (1 + Math.sin(t / 62) * Math.sin(t / 143)) + 0.2 * Math.random() : 0.04); }, 50),
          ];
        }}
        onTalkEnd={(reason) => {
          stop(); setLog(reason);
          // TODO: stop the recorder, send to your agent, then setChanges(result)
          if (reason === 'send') { setTranscript(SCRIPT.join(' ')); setTimeout(() => setChanges(CHANGES), 1500); }
        }}
        onApply={() => setLog('applied')} onDiscard={() => setLog('discarded')}
      >
        <View style={s.screen}>
          <Text style={s.h}>Parabolic</Text>
          <Text style={s.g}>{'Good morning.\nYou have 0 events,\n0 meetings and\n0 tasks today.'}</Text>
          <Text style={s.log} testID="log">{log}</Text>
        </View>
      </LiquidFab>
    </GestureHandlerRootView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#020408', padding: 20, paddingTop: 60 },
  h: { color: '#F7FAFF', fontSize: 22, fontWeight: '700' },
  g: { color: '#F7FAFF', fontSize: 24, lineHeight: 32, marginTop: 28 },
  log: { color: '#8799B4', marginTop: 24 },
});
