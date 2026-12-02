import { z } from 'zod';

export const VerifyRequestSchema = z.object({
  challengeId: z.string().min(1).max(128),
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{1,32}$/, 'Invalid AtCoder username format'),
  expectedToken: z
    .string()
    .trim()
    .regex(/^CP-[A-Za-z0-9]{16,64}$/, 'Invalid verification token format'),
  requestId: z.string().min(8).max(128),
  timestamp: z.union([z.number().int().positive(), z.string().min(1)])
});

export type VerifyRequestInput = z.infer<typeof VerifyRequestSchema>;

export type VerificationOutcome =
  | 'VERIFIED'
  | 'TOKEN_MISMATCH'
  | 'MISSING_AFFILIATION'
  | 'AMBIGUOUS_PROFILE'
  | 'USER_NOT_FOUND'
  | 'ATCODER_FORBIDDEN'
  | 'ATCODER_RATE_LIMITED'
  | 'ATCODER_UPSTREAM_ERROR'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_ERROR'
  | 'INVALID_HTML';

export interface SignedVerificationPayload {
  challengeId: string;
  username: string;
  verified: boolean;
  outcome: VerificationOutcome;
  verifiedAt: string;
  expiresAt: string;
  requestId: string;
  httpStatus: number | null;
  fieldChecked: string | null;
  message: string;
}

export interface SignedVerificationResponse {
  payload: SignedVerificationPayload;
  signature: string;
  algorithm: 'HMAC-SHA256';
}
