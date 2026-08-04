/**
 * React Native entry point. Registers the root component with the native
 * runtime; everything else lives under `src/`.
 */
import { AppRegistry } from 'react-native';
import App from './src/App';
import appConfig from './app.json';

AppRegistry.registerComponent(appConfig.name, () => App);
