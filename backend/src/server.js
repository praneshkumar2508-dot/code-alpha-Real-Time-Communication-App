import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { env, getCapabilityStatus } from './config/env.js';
import { registerSocketHandlers } from './sockets/index.js';

const app = createApp();
const server = http.createServer(app);

export const io = new SocketIOServer(server, {
  cors: {
    origin: env.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 1e6
});

app.set('io', io);
registerSocketHandlers(io);

server.listen(env.port, () => {
  const caps = getCapabilityStatus();
  console.log(`[VYRA Backend] Listening on port ${env.port} (${env.nodeEnv})`);
  console.log(`[VYRA Backend] Supabase: ${caps.supabaseConfigured ? 'configured' : 'NOT configured'}`);
  console.log(`[VYRA Backend] Media mode: ${caps.mediaMode}`);
  console.log(`[VYRA Backend] AI Intelligence: ${caps.aiConfigured ? 'configured' : 'heuristic fallback / awaiting API key'}`);
});
