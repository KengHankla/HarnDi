import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiError } from '../common/api-error';
import { BillsService } from './bills.service';

const BEARER = /^Bearer ([0-9a-fA-F]{64})$/;

// The owner key is 32 random bytes as 64 hex characters, sent only in the Authorization header.
export function bearerKey(header: string | undefined): string {
  const m = header ? BEARER.exec(header) : null;
  if (!m) throw new ApiError(401, 'unauthorized', 'ต้องมีรหัสเจ้าของบิลในหัวข้อ Authorization');
  return m[1].toLowerCase();
}

@Controller('api/bills')
export class BillsController {
  constructor(private readonly bills: BillsService) {}

  @Post()
  create(
    @Headers('authorization') auth: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { bill, created } = this.bills.create(bearerKey(auth), body);
    res.status(created ? 201 : 200);
    return bill;
  }

  @Get(':id')
  get(@Param('id') id: string, @Headers('authorization') auth: string | undefined) {
    return this.bills.get(id, bearerKey(auth));
  }

  @Put(':id')
  update(@Param('id') id: string, @Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    return this.bills.update(id, bearerKey(auth), body);
  }

  @Post(':id/preview')
  @HttpCode(200)
  preview(@Param('id') id: string, @Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    return this.bills.preview(id, bearerKey(auth), body);
  }

  @Post(':id/confirm-items')
  @HttpCode(200)
  confirm(@Param('id') id: string, @Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    return this.bills.confirmItems(id, bearerKey(auth), body);
  }
}
