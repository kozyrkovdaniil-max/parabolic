/**
 * Turns this checkout's app.json into "Parabolic Preview", an app of its own that installs beside the real one. Run by
 * .github/workflows/pixel-apk.yml on a fresh checkout; do not commit what it writes.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../app.json', import.meta.url);
const app = JSON.parse(readFileSync(file, 'utf8'));
app.expo.name = 'Parabolic Preview';
app.expo.android.package = 'studio.dfrnt.parabolic.preview';
writeFileSync(file, `${JSON.stringify(app, null, 2)}\n`);
