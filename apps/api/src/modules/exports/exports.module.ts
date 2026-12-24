import { Module } from '@nestjs/common';
import { AnalyticsService } from '../analytics/analytics.service';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

@Module({
  controllers: [ExportsController],
  providers: [ExportsService, AnalyticsService],
})
export class ExportsModule {}
