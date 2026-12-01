import { ENTRIES_DEFAULT_LIMIT, ENTRIES_MAX_LIMIT, isEntryId } from '@ledger-agent/ledger';
import { z } from 'zod';

export const createAccountBodySchema = z.object({
  // Trimmed before the length checks: whitespace-only is rejected, stored owners have no padding.
  owner: z.string().trim().min(1).max(120),
});
export type CreateAccountBody = z.output<typeof createAccountBodySchema>;

export const accountIdSchema = z.uuid();

export const listEntriesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(ENTRIES_MAX_LIMIT).default(ENTRIES_DEFAULT_LIMIT),
  before_id: z.string().refine(isEntryId, 'must be a positive integer id').optional(),
});
export type ListEntriesQuery = z.output<typeof listEntriesQuerySchema>;
