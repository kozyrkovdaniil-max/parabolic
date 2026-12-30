import { Switch } from 'react-native';
import { Group, InfoRow, NavRow } from './parts';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { useStore } from '@/state/store';

/** Where the readings come from, and whether they may change the plan. Shown on Health and on its detail page. */
export function HealthSignals() {
  const connected = useStore(s => s.healthConsent != null && s.healthConsent.revokedAt == null);
  const adapt = useStore(s => s.settings.adaptToHealth);
  const setAdapt = useStore(s => s.setAdaptToHealth);
  return (
    <Group title="Signals">
      <NavRow icon="heart" title="Health Connect" href="/health-connect"
        status={connected ? 'Connected · sleep, HRV, resting heart rate, steps' : 'Not connected · optional'} tone={connected ? 'on' : 'off'} />
      <InfoRow icon="pulse" title="Adapt to health signals"
        detail={adapt ? 'On: a low-recovery day can suggest a lighter plan. You approve each change.' : 'Off: only your calendar and how you feel count.'}
        trailing={<Switch value={adapt} onValueChange={v => { haptic.tick(); setAdapt(v); }} accessibilityLabel="Adapt to health signals"
          trackColor={{ true: paper.color.accentCobalt, false: paper.color.surfaceSelected }} thumbColor={paper.color.textPrimary} />} />
    </Group>
  );
}
