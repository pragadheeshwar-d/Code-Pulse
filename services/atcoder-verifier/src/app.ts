import express from 'express';
import helmet from 'helmet';
import { getConfig, VerifierConfig } from './config.js';
import { AtCoderVerificationService } from './services/verification-service.js';
import { createHealthRouter } from './routes/health.js';
import { createVerifyRouter } from './routes/verify.js';
import { errorHandler } from './middleware/error-handler.js';

export function createVerifierApp(customConfig?: Partial<VerifierConfig>) {
  const cfg = { ...getConfig(), ...customConfig };
  const app = express();

  const helmetMw = typeof helmet === 'function' ? helmet : (helmet as any).default;
  if (typeof helmetMw === 'function') {
    app.use(helmetMw());
  }
  app.use(express.json({ limit: '32kb' }));

  const verificationService = new AtCoderVerificationService(
    cfg.signingSecret,
    cfg.requestTimeoutMs,
    cfg.responseTtlSeconds
  );

  app.use(createHealthRouter());
  app.use(createVerifyRouter(cfg.serviceSecret, verificationService));

  app.use((_req, res) => {
    res.status(404).json({ success: false, error: 'Not found' });
  });

  app.use(errorHandler);
  return app;
}
