import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Check API liveness status' })
  check() {
    return {
      status: 'ok',
      service: 'ledgerflow-api',
      timestamp: new Date().toISOString(),
    };
  }
}
