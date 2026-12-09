const state = {
  ready: false,
  config: {
    appName: 'VYRA',
    tagline: 'Meet. Collaborate. Execute.',
    supabaseUrl: '',
    supabaseAnonKey: '',
    livekitUrl: '',
    capabilities: {
      supabaseConfigured: false,
      livekitConfigured: false,
      aiConfigured: false,
      mediaMode: 'webrtc-signaling-fallback'
    }
  },
  session: null,
  user: null,
  profile: null
};

const listeners = new Set();

export function getState() {
  return state;
}

export function setState(patch) {
  Object.assign(state, patch);
  for (const listener of listeners) {
    listener(state);
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
