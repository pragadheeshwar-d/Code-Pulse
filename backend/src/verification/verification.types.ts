import { PlatformType } from '../types/index.js';

export type VerificationPlatform = PlatformType;

export interface VerificationChallengeRecord {
  id: string;
  user_id: string;
  platform: VerificationPlatform;
  username: string;
  token_hash: string;
  token_preview: string;
  expected_field: string;
  instructions: string;
  profile_url: string;
  expires_at: string;
  attempts: number;
  max_attempts: number;
  consumed_at: string | null;
  created_at: string;
}

export interface VerificationStartResponse {
  challenge_id: string;
  platform: VerificationPlatform;
  username: string;
  token: string;
  expected_field: string;
  instructions: string;
  profile_url: string;
  expires_at: string;
  attempts_remaining: number;
}

export interface VerificationStatusResponse {
  has_active_challenge: boolean;
  is_verified: boolean;
  platform: VerificationPlatform;
  username?: string;
  token_preview?: string;
  expected_field?: string;
  instructions?: string;
  profile_url?: string;
  expires_at?: string;
  attempts?: number;
  max_attempts?: number;
  attempts_remaining?: number;
}

export interface VerificationConfirmResponse {
  success: boolean;
  verified: boolean;
  platform: VerificationPlatform;
  username: string;
  verified_at?: string;
  message: string;
  account?: any;
  syncResult?: any;
}

export interface VerificationResult {
  verified: boolean;
  platform: VerificationPlatform;
  username: string;
  field_checked: string;
  found_value?: string;
  error?: string;
  details?: string;
}

export interface IVerificationAdapter {
  readonly platform: VerificationPlatform;
  getExpectedField(): string;
  getInstructions(token: string, username: string): string;
  getSettingsUrl?(username: string): string;
  verifyToken(username: string, token: string, challengeCreatedAt?: string): Promise<VerificationResult>;
}
