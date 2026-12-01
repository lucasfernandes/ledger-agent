import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  type Balance,
  createAccount,
  type Entry,
  getBalance,
  listEntries,
} from '@ledger-agent/ledger';
import type { Pool } from 'pg';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DB_POOL } from '../database/database.providers';
import {
  accountIdSchema,
  type CreateAccountBody,
  createAccountBodySchema,
  type ListEntriesQuery,
  listEntriesQuerySchema,
} from './accounts.schemas';

@Controller('accounts')
export class AccountsController {
  constructor(@Inject(DB_POOL) private readonly pool: Pool) {}

  @Post()
  @HttpCode(201)
  async create(
    @Body(new ZodValidationPipe(createAccountBodySchema)) body: CreateAccountBody,
  ): Promise<{ id: string }> {
    const account = await createAccount(this.pool, body.owner);
    return { id: account.id };
  }

  @Get(':id/balance')
  balance(@Param('id', new ZodValidationPipe(accountIdSchema)) id: string): Promise<Balance> {
    return getBalance(this.pool, id);
  }

  @Get(':id/entries')
  entries(
    @Param('id', new ZodValidationPipe(accountIdSchema)) id: string,
    @Query(new ZodValidationPipe(listEntriesQuerySchema)) query: ListEntriesQuery,
  ): Promise<Entry[]> {
    return listEntries(this.pool, id, query.limit, query.before_id);
  }
}
