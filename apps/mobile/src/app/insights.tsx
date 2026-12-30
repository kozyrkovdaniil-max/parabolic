import { useEffect } from 'react';
import { openHealth } from '@/components/open-health';

/** Insights is the Health page now. An old link to it lands there. */
export default function InsightsRoute() {
  useEffect(openHealth, []);
  return null;
}
