import dotenv from 'dotenv';

dotenv.config();

export interface VerifierConfig {
  port: number;
  nodeEnv: string;
  serviceSecret: string;
  signingSecret: string;
  requestTimeoutMs: number;
  responseTtlSeconds: number;
}

export function getConfig(): VerifierConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const serviceSecret = process.env.ATCODER_VERIFIER_SERVICE_SECRET || 'dev_atcoder_verifier_service_secret_32_chars_min';
  const signingSecret = process.env.ATCODER_VERIFIER_SIGNING_SECRET || 'dev_atcoder_verifier_signing_secret_32_chars_min';

  if (nodeEnv === 'production') {
    if (!process.env.ATCODER_VERIFIER_SERVICE_SECRET || process.env.ATCODER_VERIFIER_SERVICE_SECRET.length < 32) {
      throw new Error('ATCODER_VERIFIER_SERVICE_SECRET must be at least 32 characters in production.');
    }
    if (!process.env.ATCODER_VERIFIER_SIGNING_SECRET || process.env.ATCODER_VERIFIER_SIGNING_SECRET.length < 32) {
      throw new Error('ATCODER_VERIFIER_SIGNING_SECRET must be at least 32 characters in production.');
    }
  }

  return {
    port: Number(process.env.PORT || 5050),
    nodeEnv,
    serviceSecret,
    signingSecret,
    requestTimeoutMs: Math.min(Math.max(Number(process.env.REQUEST_TIMEOUT_MS || 8000), 2000), 15000),
    responseTtlSeconds: Math.min(Math.max(Number(process.env.RESPONSE_TTL_SECONDS || 120), 30), 600)
  };
}
