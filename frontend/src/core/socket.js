import { io } from 'socket.io-client';
import { getAccessToken } from './api.js';
import { getApiBaseUrl } from './supabase.js';

let activeSocket = null;

export async function connectSocket() {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Authentication required for real-time connection.');
  }

  if (activeSocket && activeSocket.connected) {
    return activeSocket;
  }

  if (activeSocket) {
    activeSocket.disconnect();
  }

  const baseUrl = getApiBaseUrl() || window.location.origin;
  activeSocket = io(baseUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out connecting to real-time signaling server.'));
    }, 8000);

    activeSocket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    activeSocket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  return activeSocket;
}

export function getSocket() {
  return activeSocket;
}

export function disconnectSocket() {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }
}
