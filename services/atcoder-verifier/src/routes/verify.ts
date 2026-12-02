import { Router } from 'express';
import { VerifyRequestSchema } from '../schemas/verification.schema.js';
import { AtCoderVerificationService } from '../services/verification-service.js';
import { requireServiceAuth } from '../middleware/service-auth.js';
import { verifyRateLimiter } from '../middleware/rate-limit.js';

export function createVerifyRouter(serviceSecret: string, verificationService: AtCoderVerificationService) {
  const router = Router();

  router.post(
    '/internal/atcoder/verify',
    verifyRateLimiter,
    requireServiceAuth(serviceSecret),
    async (req, res) => {
      const parsed = VerifyRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues.map(i => i.message).join('; ')
        });
        return;
      }

      const signedResult = await verificationService.verify(parsed.data);
      res.json({
        success: true,
        data: signedResult
      });
    }
  );

  return router;
}
