import { Request, Response, NextFunction } from 'express';

export function sendSanitizedError(res: Response, req: Request, err: any, statusCode = 500): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const requestId = (req.headers['x-request-id'] as string) || (res.getHeader('X-Request-Id') as string) || `req_${Date.now()}`;

  console.error(`[Error] [${requestId}] ${req.method} ${req.originalUrl}:`, err?.stack || err?.message || err);

  res.status(statusCode).json({
    success: false,
    code: statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
    error: isProduction && statusCode >= 500
      ? 'An unexpected error occurred. Please try again later.'
      : err?.message || 'Internal server error',
    request_id: requestId,
    ...(isProduction ? {} : { stack: err?.stack })
  });
}

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const statusCode = err.status || err.statusCode || 500;
  sendSanitizedError(res, req, err, statusCode);
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    error: `Cannot ${req.method} ${req.originalUrl}`
  });
}
