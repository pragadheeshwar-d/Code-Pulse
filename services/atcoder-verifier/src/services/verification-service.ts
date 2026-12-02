import { AtCoderClient } from './atcoder-client.js';
import { parseAtCoderProfileHtml, isExactTokenMatch } from './profile-parser.js';
import { signVerificationResponse } from './response-signing.js';
import {
  VerifyRequestInput,
  SignedVerificationPayload,
  SignedVerificationResponse,
  VerificationOutcome
} from '../schemas/verification.schema.js';

export class AtCoderVerificationService {
  private client: AtCoderClient;

  constructor(
    private signingSecret: string,
    private timeoutMs: number = 8000,
    private responseTtlSeconds: number = 120
  ) {
    this.client = new AtCoderClient(this.timeoutMs);
  }

  async verify(input: VerifyRequestInput): Promise<SignedVerificationResponse> {
    const start = Date.now();
    const fetchResult = await this.client.fetchProfileHtml(input.username);

    let verified = false;
    let outcome: VerificationOutcome = 'NETWORK_ERROR';
    let fieldChecked: string | null = null;
    let message = '';

    if (!fetchResult.ok || !fetchResult.html) {
      outcome = fetchResult.errorCategory === 'NONE' ? 'NETWORK_ERROR' : fetchResult.errorCategory;
      message = fetchResult.errorMessage || 'Failed to retrieve AtCoder profile.';
    } else {
      const parsed = parseAtCoderProfileHtml(fetchResult.html, input.username);
      if (!parsed.valid || !parsed.affiliation) {
        outcome = parsed.errorCode || 'INVALID_HTML';
        message = parsed.reason || 'Could not extract Affiliation from AtCoder profile.';
      } else if (isExactTokenMatch(parsed.affiliation, input.expectedToken)) {
        verified = true;
        outcome = 'VERIFIED';
        fieldChecked = 'Affiliation';
        message = `AtCoder ownership verified for '@${input.username}'.`;
      } else {
        verified = false;
        outcome = 'TOKEN_MISMATCH';
        fieldChecked = 'Affiliation';
        message = `Affiliation did not exactly match the expected verification token.`;
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.responseTtlSeconds * 1000);

    const payload: SignedVerificationPayload = {
      challengeId: input.challengeId,
      username: input.username,
      verified,
      outcome,
      verifiedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      requestId: input.requestId,
      httpStatus: fetchResult.status,
      fieldChecked,
      message
    };

    // Structured log (never logs expectedToken or secrets)
    console.log(JSON.stringify({
      service: 'atcoder-verifier',
      requestId: input.requestId,
      challengeId: input.challengeId,
      username: input.username,
      outcome,
      httpStatus: fetchResult.status,
      latencyMs: Date.now() - start
    }));

    return signVerificationResponse(payload, this.signingSecret);
  }
}
