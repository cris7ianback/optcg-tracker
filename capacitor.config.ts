import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cris7ianback.logposetcg',
  appName: 'Log Pose TCG',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#060911',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
