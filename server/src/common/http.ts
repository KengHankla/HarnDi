// HTTP-level guards: no caching, per-IP rate limit, JSON body size and parse errors.
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from './api-error';

export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
}

// Fixed one-minute window per client IP. Counts every request, including failed ones.
export function rateLimit(perMinute: number) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    if (windows.size > 10_000) {
      for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
    }
    let w = windows.get(ip);
    if (!w || w.resetAt <= now) {
      w = { count: 0, resetAt: now + 60_000 };
      windows.set(ip, w);
    }
    w.count += 1;
    if (w.count > perMinute) {
      res.setHeader('Retry-After', String(Math.ceil((w.resetAt - now) / 1000)));
      res.status(429).json({ error: 'rate_limited', message: 'เรียกบ่อยเกินไป ลองใหม่อีกสักครู่' });
      return;
    }
    next();
  };
}

// Body parser errors reach here before any route runs.
export function bodyErrorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  const e = err as { type?: string } | null;
  if (e && e.type === 'entity.too.large') {
    res.status(413).json({ error: 'payload_too_large', message: 'ข้อมูลที่ส่งมาใหญ่เกินไป' });
    return;
  }
  if (e && e.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'bad_json', message: 'รูปแบบ JSON ไม่ถูกต้อง' });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  next(err);
}
