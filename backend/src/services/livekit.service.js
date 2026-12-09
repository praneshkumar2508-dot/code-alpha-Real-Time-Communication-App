import { AccessToken } from 'livekit-server-sdk';
import { env, getCapabilityStatus } from '../config/env.js';

export function buildIceServers() {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];

  if (env.turnUrls) {
    const urls = env.turnUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      iceServers.push({
        urls,
        ...(env.turnUsername ? { username: env.turnUsername } : {}),
        ...(env.turnCredential ? { credential: env.turnCredential } : {})
      });
    }
  }

  return iceServers;
}

export async function createMediaConnectionConfig({ meeting, participant, user }) {
  const { livekitConfigured } = getCapabilityStatus();

  if (livekitConfigured) {
    const at = new AccessToken(env.livekitApiKey, env.livekitApiSecret, {
      identity: user.id,
      name: participant.display_name,
      ttl: '4h',
      metadata: JSON.stringify({
        role: participant.role
      })
    });

    at.addGrant({
      roomJoin: true,
      room: `vyra-${meeting.id}`,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: participant.role === 'host'
    });

    const token = await at.toJwt();
    return {
      mode: 'livekit-sfu',
      livekitUrl: env.livekitUrl,
      roomName: `vyra-${meeting.id}`,
      token,
      iceServers: buildIceServers()
    };
  }

  return {
    mode: 'webrtc-signaling-fallback',
    roomName: `vyra-${meeting.id}`,
    iceServers: buildIceServers(),
    maxRecommendedMeshParticipants: 6
  };
}
