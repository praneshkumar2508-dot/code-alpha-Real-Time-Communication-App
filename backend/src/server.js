import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { env, getCapabilityStatus, isCorsOriginAllowed } from './config/env.js';
import { registerSocketHandlers } from './sockets/index.js';

const app = createApp();
const server = http.createServer(app);

export const io = new SocketIOServer(server, {
  cors: {
    origin(origin, callback) {
      if (isCorsOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Socket origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST']
  },
  pingTimeout: 25000,
  pingInterval: 20000,
  maxHttpBufferSize: 1e6
});

app.set('io', io);
registerSocketHandlers(io);

server.listen(env.port, '0.0.0.0', () => {
  const caps = getCapabilityStatus();
  console.log(`[VYRA Backend] Listening on 0.0.0.0:${env.port} (${env.nodeEnv})`);
  console.log(`[VYRA Backend] Supabase: ${caps.supabaseConfigured ? 'configured' : 'NOT configured'}`);
  console.log(`[VYRA Backend] Media mode: ${caps.mediaMode}`);
  console.log(`[VYRA Backend] AI Intelligence: ${caps.aiConfigured ? 'configured' : 'heuristic fallback / awaiting API key'}`);
});

function gracefulShutdown(signal) {
  console.log(`[VYRA Backend] Received ${signal}. Closing Socket.IO and HTTP server gracefully...`);
  io.close(() => {
    server.close(() => {
      console.log('[VYRA Backend] Shutdown complete.');
      process.exit(0);
    });
  });

  setTimeout(() => {
    console.warn('[VYRA Backend] Forced exit after graceful shutdown timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
