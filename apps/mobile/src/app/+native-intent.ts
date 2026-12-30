/** Old links to the removed Holding co. and Delegate screens open Home (PAR-184). */
function removedRoute(path: string): boolean {
  const route = path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '');
  return /^(holding|delegate|delegate-brief)([/?#]|$)/.test(route);
}

/** Where a link from outside goes. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return removedRoute(path) ? '/' : path;
}
