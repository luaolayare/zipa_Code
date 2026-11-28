// Complemento de Expo: con "orientation": "portrait", Android declara la función android.hardware.screen.portrait
// como obligatoria y Play avisa que la app no estará disponible en tabletas y Chromebooks horizontales.
// Aquí se marca como opcional (android:required="false"): la app sigue siendo vertical, pero se puede instalar en ellos.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function pantallaVerticalOpcional(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const usos = (manifest['uses-feature'] = manifest['uses-feature'] ?? []);
    const nombre = 'android.hardware.screen.portrait';
    const actual = usos.find((u) => u.$?.['android:name'] === nombre);
    if (actual) actual.$['android:required'] = 'false';
    else usos.push({ $: { 'android:name': nombre, 'android:required': 'false' } });
    return cfg;
  });
};
