import { router } from 'expo-router';
import { useStore } from '@/state/store';
import { PAGE } from './pages';

/** Goes to Health from a screen over the main pages: back to the pager already there, never a second one on top. */
export function openHealth() {
  useStore.getState().requestPage(PAGE.health);
  router.dismissTo('/');
}
