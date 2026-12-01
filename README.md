# Ledger Agent

An AI agent that investigates financial discrepancies on a payments ledger (simulated payment provider).

Status: work in progress. Full plan in [docs/plan.en-US.md](docs/plan.en-US.md) (English) and [docs/plan-pt-BR.md](docs/plan-pt-BR.md) (Portuguese original).

## Development

Requirements: Node.js 22.12+ and Docker.

```sh
cp .env.example .env               # dev values; .env is never committed
docker compose up -d postgres      # Postgres 16 + pgvector on localhost:5432
npm ci
npm run migrate                    # apply migrations (npm run migrate:down reverts the last one)
```

| Command                                      | What it does                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run build`                              | Compile all workspaces (`tsc -b`)                                                                   |
| `npm run typecheck`                          | Type-check sources and tests                                                                        |
| `npm run lint`                               | ESLint and Prettier check (`npm run format` fixes formatting)                                       |
| `npm test`                                   | Unit and integration tests (integration tests need Docker)                                          |
| `npm run test:unit` / `npm run test:int`     | Only unit or only integration tests                                                                 |
| `npm run start:api`                          | Start the API on `API_HOST`:`API_PORT` (default 0.0.0.0:3000) after `npm run build` (`GET /health`) |
| `npm run start:worker` / `npm run start:mcp` | Start the worker or the MCP stdio server after `npm run build`                                      |
