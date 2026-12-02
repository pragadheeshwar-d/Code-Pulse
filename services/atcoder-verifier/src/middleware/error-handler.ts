import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction): void {
  const status = err?.status || 400;
  res.status(status).json({
    success: false,
    error: err?.message || 'Unexpected verifier error'
  });
}
