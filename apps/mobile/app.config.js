/**
 * `app.json` is the app. With PARABOLIC_PREVIEW=1 it becomes "Parabolic Preview", an app of its own that installs
 * beside the real one with its own data (PAR-182). Nothing else may change here.
 */
module.exports = ({ config }) =>
  process.env.PARABOLIC_PREVIEW === '1'
    ? { ...config, name: 'Parabolic Preview', android: { ...config.android, package: 'studio.dfrnt.parabolic.preview' } }
    : config;
