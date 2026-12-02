import crypto from 'node:crypto';
import { SignedVerificationPayload, SignedVerificationResponse } from '../schemas/verification.schema.js';

export function canonicalPayloadString(payload: SignedVerificationPayload): string {
  return JSON.stringify({
    challengeId: payload.challengeId,
    username: payload.username,
    verified: payload.verified,
    outcome: payload.outcome,
    verifiedAt: payload.verifiedAt,
    expiresAt: payload.expiresAt,
    requestId: payload.requestId,
    httpStatus: payload.httpStatus,
    fieldChecked: payload.fieldChecked
  });
}

export function signVerificationResponse(
  payload: SignedVerificationPayload,
  signingSecret: string
): SignedVerificationResponse {
  const canonical = canonicalPayloadString(payload);
  const signature = crypto
    .createHmac('sha256', signingSecret)
    .update(canonical)
    .digest('hex');

  return {
    payload,
    signature,
    algorithm: 'HMAC-SHA256'
  };
}

export function verifyResponseSignature(
  response: SignedVerificationResponse,
  signingSecret: string
): boolean {
  if (!response?.payload || !response?.signature || response.algorithm !== 'HMAC-SHA256') {
    return false;
  }
  const canonical = canonicalPayloadString(response.payload);
  const expectedSig = crypto
    .createHmac('sha256', signingSecret)
    .update(canonical)
    .digest('hex');

  const sigBuf = Buffer.from(response.signature, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
