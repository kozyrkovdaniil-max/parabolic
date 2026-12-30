const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// A module's code runs when something first asks for it, not when a file that imports it loads.
config.transformer.getTransformOptions = async () => ({ transform: { experimentalImportSupport: true, inlineRequires: true } });

/**
 * Code the app never reaches, resolved to an empty module. `test/bundle-stubs.test.ts` holds this list to what the
 * sources really use.
 */
const leftOut = {
  // Optional packages expo-router asks for inside a `try`, for native tabs and toolbars. The app has neither.
  packages: ['expo-symbols', '@expo/ui'],
  // number-flow-react-native fades the edges of its digits with this one.
  kept: ['@expo/ui/community/masked-view'],
  // Reanimated's list of entering and exiting animations loads every preset. The app and its libraries use Fade.
  presets: ['Bounce', 'Flip', 'Lightspeed', 'Pinwheel', 'Roll', 'Rotate', 'Slide', 'Stretch', 'Zoom'],
};
const fromPackage = new RegExp(`^(${leftOut.packages.join('|')})(/|$)`);
const presetList = /react-native-reanimated\/(src|lib\/module)\/layoutReanimation\/defaultAnimations\/index\.[jt]s$/;

function isLeftOut(name, from) {
  if (fromPackage.test(name)) return !leftOut.kept.includes(name);
  return presetList.test(from) && leftOut.presets.includes(name.replace(/^\.\/|\.js$/g, ''));
}

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) =>
  isLeftOut(name, context.originModulePath)
    ? { type: 'empty' }
    : (upstream ?? context.resolveRequest)(context, name, platform);

// Not enumerable, so Metro does not warn about an option it does not know.
module.exports = Object.defineProperty(config, 'leftOut', { value: leftOut });
