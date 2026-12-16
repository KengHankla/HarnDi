import { DynamicModule, Module } from '@nestjs/common';
import { BillsController } from './bills/bills.controller';
import { BillStore } from './bills/bill.store';
import { BillsService } from './bills/bills.service';

export interface AppOptions {
  dbPath: string;
  rateLimitPerMinute: number;
}

export const APP_OPTIONS = Symbol('APP_OPTIONS');

@Module({})
export class AppModule {
  static register(opts: AppOptions): DynamicModule {
    return {
      module: AppModule,
      controllers: [BillsController],
      providers: [
        { provide: APP_OPTIONS, useValue: opts },
        { provide: BillStore, useFactory: () => new BillStore(opts.dbPath) },
        BillsService,
      ],
    };
  }
}
