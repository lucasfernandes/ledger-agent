import { Controller, Get } from '@nestjs/common';

export interface HealthResponse {
  status: 'ok';
}

// TODO(slice 1): add oldest_active_xid_age_seconds from pg_stat_activity (plan section 10).
@Controller('health')
export class HealthController {
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
