const capacitorConfig = {
  appId: 'com.zendaforge.joboraai',
  appName: 'JOBORA AI',
  webDir: '.next',
  server: {
    // Set to your deployed production Cloud Run / Next.js URL when packaging native mobile builds
    url: process.env.CAPACITOR_SERVER_URL || 'http://localhost:3000',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'automatic',
  },
};

export default capacitorConfig;
