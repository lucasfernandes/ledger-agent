import { z } from 'zod';

// Environment variables from docs/plan.en-US.md section 6, plus API_PORT and API_HOST for the API
// listener (not in the plan's table).
// OLLAMA_CONTEXT_LENGTH is an Ollama server variable, not read by the app, so it is
// documented in .env.example only.

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// URL' });
const httpUrl = z.url({ protocol: /^https?$/, error: 'must be an http(s):// URL' });
const secret = z.string().min(1, 'must not be empty');

const positiveInt = (defaultValue: number) =>
  z.coerce.number().int().positive().default(defaultValue);
const nonNegativeInt = (defaultValue: number) =>
  z.coerce.number().int().min(0).default(defaultValue);
const nonNegativeNumber = (defaultValue: number) =>
  z.coerce.number().finite().min(0).default(defaultValue);

const cronExpression = z
  .string()
  .trim()
  .refine(
    (value) => [5, 6].includes(value.split(/\s+/).length),
    'must be a cron expression with 5 or 6 fields',
  );

/** Percent-decodes a URL password; undefined when the encoding is malformed. */
function decodePassword(encoded: string): string | undefined {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}

export const configSchema = z
  .object({
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_HOST: z.string().trim().min(1, 'must not be empty').default('0.0.0.0'),

    DATABASE_URL: postgresUrl.default('postgres://ledger:ledger@localhost:5432/ledger'),
    MCP_DB_PASSWORD: secret,
    MCP_DATABASE_URL: postgresUrl,
    ADMIN_API_KEY: secret,
    WEBHOOK_SIGNING_SECRET: secret,

    LLM_BASE_URL: httpUrl.default('http://localhost:11434/v1'),
    LLM_MODEL: z.string().min(1).default('qwen2.5:7b'),
    LLM_API_KEY: z.string().default(''),
    EMBED_MODEL: z.string().min(1).default('nomic-embed-text'),
    EMBED_DIM: positiveInt(768),
    LLM_PRICE_IN_PER_1K: nonNegativeNumber(0),
    LLM_PRICE_OUT_PER_1K: nonNegativeNumber(0),

    AGENT_MAX_STEPS: positiveInt(8),
    AGENT_MAX_TOKENS: positiveInt(60000),
    AGENT_STEP_TIMEOUT_MS: positiveInt(120000),
    AGENT_RUN_TIMEOUT_MS: positiveInt(900000),
    AGENT_TOOL_RESULT_MAX_CHARS: positiveInt(4000),
    AGENT_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.2),
    AGENT_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.6),

    CONSUMER_BATCH_SIZE: positiveInt(50),
    CONSUMER_MAX_ATTEMPTS: positiveInt(5),
    CONSUMER_MAX_ATTEMPTS_AGENT: positiveInt(8),
    CONSUMER_POLL_INTERVAL_MS: positiveInt(2000),
    EVENTS_RETENTION_DAYS: positiveInt(30),

    PG_IDLE_IN_TX_TIMEOUT_MS: positiveInt(60000),
    PG_STATEMENT_TIMEOUT_MS: positiveInt(30000),

    RECONCILE_CRON: cronExpression.default('*/5 * * * *'),
    RECONCILE_GRACE_SECONDS: nonNegativeInt(120),
    RECONCILE_RUN_TIMEOUT_SECONDS: positiveInt(600),
  })
  .superRefine((config, ctx) => {
    // Plan section 6: the password in MCP_DATABASE_URL must equal MCP_DB_PASSWORD.
    // URL.password keeps the percent-encoding, so decode it before comparing.
    const password = decodePassword(new URL(config.MCP_DATABASE_URL).password);
    if (password === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['MCP_DATABASE_URL'],
        message: 'password has invalid percent-encoding (encode % as %25)',
      });
    } else if (password !== config.MCP_DB_PASSWORD) {
      ctx.addIssue({
        code: 'custom',
        path: ['MCP_DATABASE_URL'],
        message: 'password must equal MCP_DB_PASSWORD',
      });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;
