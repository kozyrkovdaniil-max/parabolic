/** The one button at the top of Health: the next thing that would make the readings more certain, or none. */
import type { HealthSample, Instant, SubjectiveReport } from '@parabolic/shared';
import { todaysCheckIn } from './check-in';

export interface HealthStep { label: string; icon: 'heart' | 'plus'; href: '/health-connect' | '/check-in' }
interface Slices {
  demo: boolean; now: Instant; samples: HealthSample[]; reports: SubjectiveReport[];
  healthConsent: { revokedAt?: Instant | null } | null; settings: { timeZone: string };
}

// The same two objects every time, so a store selector stays still while the answer does.
const CONNECT: HealthStep = { label: 'Connect Health Connect', icon: 'heart', href: '/health-connect' };
const CHECK_IN: HealthStep = { label: 'Check in to raise confidence', icon: 'plus', href: '/check-in' };

export function healthNextStep(s: Slices): HealthStep | null {
  const connected = s.demo || (s.healthConsent != null && s.healthConsent.revokedAt == null);
  if (!connected) return CONNECT;
  return todaysCheckIn(s.reports, s.now, s.settings.timeZone) == null ? CHECK_IN : null;
}
