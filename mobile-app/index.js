import 'react-native-gesture-handler';
// Crash reports (2026-11-28): set up first, so a crash while the app starts is caught too.
import { wrapApp } from './src/sentry';
import { registerRootComponent } from 'expo';
// App health reports (2026-12-23): slow taps, freezes, errors, the app closing by itself.
import { startHealth } from './src/health/health';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
void startHealth();
registerRootComponent(wrapApp(App));

// Home screen widgets (mockup W2, Cath 2026-10-30): only in the installed Android app.
import { widgetsAvailable } from './src/widgets/available';
if (widgetsAvailable()) {
  const { registerWidgetTaskHandler } = require('react-native-android-widget');
  registerWidgetTaskHandler(require('./src/widgets/taskHandler').widgetTaskHandler);
}