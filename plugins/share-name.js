// expo-sharing calls its share extension "expo-sharing-extension", and that name is what the
// share sheet shows. Show the app's name instead.
const fs = require('fs');
const path = require('path');
const { withXcodeProject } = require('expo/config-plugins');

module.exports = (config) => withXcodeProject(config, (c) => {
  const file = path.join(c.modRequest.platformProjectRoot, 'expo-sharing-extension', 'Info.plist');
  const plist = fs.readFileSync(file, 'utf8');
  const next = plist.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/, `$1${c.name}`);
  if (next === plist) throw new Error('share-name: no CFBundleDisplayName in ' + file);
  fs.writeFileSync(file, next);
  return c;
});
