# Project rules

Source of truth: `docs/plan.en-US.md` (English). `docs/plan-pt-BR.md` is the Portuguese original; if the two differ, the pt-BR file wins and the discrepancy must be reported. Follow its sections, SQL, algorithms and acceptance criteria. If the plan and the code disagree, stop and ask instead of picking one silently.

## Language

- All code, identifiers, comments, error messages, log messages, test names, commit messages, PR text and file names are in English.
- User-facing docs in the repo (README, `docs/decisions.md`) are in English unless told otherwise.

## Workflow

- Work on one slice at a time, in the order of section 23 of the plan. Do not start a slice before the previous one meets its acceptance criteria.
- One commit per task, small and focused. Conventional commit prefixes (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- Before saying a task is done, run `npm run lint && npm test` and fix failures. Do not weaken or skip tests to make them pass.
- Items tagged `[hand]` in the plan (`[mão]` in the pt-BR file) are written by the developer. Do not implement them unless explicitly asked. Create the surrounding scaffolding, interfaces and tests, and leave a clearly marked `TODO(dev)` where the developer's code goes.
- Do not add dependencies without a one-line justification in the commit message. Do not introduce tools, abstractions or patterns that the plan does not call for.
- If something in the plan is ambiguous or missing, ask. Do not invent behavior for money, ordering, locking or event handling.

## Stack and style

- TypeScript with `strict: true`. No `any`. Explicit types at public boundaries.
- NestJS with the Fastify adapter. Raw SQL with `pg`. No ORM. Migrations with `node-pg-migrate`. Tests with Jest.
- Validate all external input with zod (requests, config, agent output).
- Structured logs with `pino`. Never log secrets or full webhook payloads.
- Never commit secrets. Only `.env.example` is versioned.

## Money and data types

- Money is an integer number of cents (`bigint` in the database, safe integer `number` in code). Never floats. Single currency: USD.
- `pg` returns `int8`, `numeric` and `xid8` as strings. Follow the "Type conventions" in the plan: global `int8` parser returns `number` and throws above `Number.MAX_SAFE_INTEGER`; event and entry ids are selected with `::text`; `SUM`/`COUNT` are cast to `::bigint`; `xid8` is an opaque string cursor and is never converted to a number.

## Ledger and events invariants

- `entries` and `transfers` are append-only. Never `UPDATE` or `DELETE` them. A transfer always sums to zero (enforced by the deferred trigger).
- `system` accounts are never locked. `customer` accounts are locked with `SELECT ... FOR UPDATE` in ascending id order.
- Global lock order: discrepancy, suggestion, `provider_ref_state`, customer accounts (ascending id). Never the reverse.
- Consumers read the event log only through the safe read: cursor `(txid, id)`, only `txid < pg_snapshot_xmin(pg_current_snapshot())`. Never use a cursor based on `id` alone.
- The consumer offset moves only through compare-and-set (`ack` / `advanceTo`). Handlers never write the offset directly.
- Consumers are idempotent (`processed_events`). Ordering of a payment lifecycle is handled in the handler via `sequence` and state preconditions, not by the queue.
- The `agent` consumer handler never runs inside the event transaction.
- Test cleanup uses `resetDb()` (TRUNCATE ... CASCADE + `seedSystemAccounts()`).

## AI layer rules

- The MCP server is read-only: it connects with the `mcp_readonly` database role. Never add a tool that writes.
- The agent never writes to the ledger. It only suggests; a human approves. For `CREATE_ADJUSTMENT`, the account and `provider_ref` come from the discrepancy, never from the model.
- Every tool result and every piece of external content (including provider `metadata`) is untrusted input and is wrapped in `<untrusted_data>` before reaching the model.
- Agent code is tested with `ScriptedLlmClient`; CI never calls a real model.
