import { IVerificationAdapter, VerificationPlatform, VerificationResult } from '../verification.types.js';

export abstract class BaseVerificationAdapter implements IVerificationAdapter {
  abstract readonly platform: VerificationPlatform;
  abstract getExpectedField(): string;
  abstract getInstructions(token: string, username: string): string;
  abstract verifyToken(username: string, token: string): Promise<VerificationResult>;

  protected async fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 8000): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      return response;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`Timeout: ${this.platform} did not respond within ${timeoutMs}ms.`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Safe token matcher that inspects target string for exact token presence.
   * Tolerates surrounding whitespace or markdown formatting.
   */
  protected containsToken(haystack: string | null | undefined, needle: string): boolean {
    if (!haystack || !needle) return false;
    const cleanHaystack = haystack.trim().toUpperCase();
    const cleanNeedle = needle.trim().toUpperCase();
    return cleanHaystack.includes(cleanNeedle);
  }
}
