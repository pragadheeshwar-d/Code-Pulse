import rateLimit from 'express-rate-limit';

const rateLimitFn = typeof rateLimit === 'function' ? rateLimit : (rateLimit as any).default;

export const verifyRateLimiter = rateLimitFn({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Verifier rate limit exceeded. Please retry shortly.' }
});
