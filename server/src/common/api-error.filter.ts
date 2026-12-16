import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { ApiError } from './api-error';

// Every error becomes { error, message, ... }. Unexpected errors show no details.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof ApiError) {
      res.status(exception.status).json({ error: exception.code, message: exception.message, ...exception.extra });
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      res.status(status).json({ error: status === 404 ? 'not_found' : 'http_error', message: 'ไม่พบเส้นทางนี้' });
      return;
    }
    res.status(500).json({ error: 'internal_error', message: 'เกิดข้อผิดพลาดในเซิร์ฟเวอร์' });
  }
}
