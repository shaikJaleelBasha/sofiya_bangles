/**
 * Sofiya Bangles Mobile Application
 * Pink & White Canonical Theme
 */

import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LoginScreen } from './src/screens/LoginScreen';
import { theme } from './src/theme';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle="dark-content"
        backgroundColor={theme.colors.surface.canvas}
      />
      <LoginScreen />
    </SafeAreaProvider>
  );
}

export default App;
