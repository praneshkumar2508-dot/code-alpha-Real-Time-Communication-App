import { Router } from 'express';
import { env, getCapabilityStatus } from '../config/env.js';
import { SUPPORTED_LANGUAGES } from '../services/translation.service.js';

const router = Router();

router.get('/health', (_req, res) => {
  const capabilities = getCapabilityStatus();
  res.json({
    status: 'ok',
    service: 'vyra-backend',
    timestamp: new Date().toISOString(),
    capabilities
  });
});

router.get('/config', (_req, res) => {
  const capabilities = getCapabilityStatus();
  res.json({
    appName: 'VYRA',
    tagline: 'Meet. Collaborate. Execute.',
    supabaseUrl: capabilities.supabaseConfigured ? env.supabaseUrl : '',
    supabaseAnonKey: capabilities.supabaseConfigured ? env.supabaseAnonKey : '',
    livekitUrl: capabilities.livekitConfigured ? env.livekitUrl : '',
    supportedLanguages: SUPPORTED_LANGUAGES,
    capabilities
  });
});

export default router;
