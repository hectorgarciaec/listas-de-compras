import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.listasdecompras.app',
  appName: 'Listas de Compras',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    Camera: {
      presentationStyle: 'fullscreen',
    },
    Preferences: {
      group: 'ListasDeComprasApp',
    },
  },
};

export default config;
