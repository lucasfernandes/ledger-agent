import { ConfigError, loadConfig } from './load-config';

const requiredVars = {
  MCP_DB_PASSWORD: 'mcp_test_password',
  MCP_DATABASE_URL: 'postgres://mcp_readonly:mcp_test_password@localhost:5432/ledger',
  ADMIN_API_KEY: 'test-admin-key',
  WEBHOOK_SIGNING_SECRET: 'test-webhook-secret',
};

function captureError(fn: () => unknown): ConfigError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ConfigError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected loadConfig to throw');
}

describe('loadConfig', () => {
  it('applies the defaults from the plan when only required variables are set', () => {
    const config = loadConfig({ ...requiredVars });

    expect(config).toEqual({
      ...requiredVars,
      API_PORT: 3000,
      API_HOST: '0.0.0.0',
      DATABASE_URL: 'postgres://ledger:ledger@localhost:5432/ledger',
      LLM_BASE_URL: 'http://localhost:11434/v1',
      LLM_MODEL: 'qwen2.5:7b',
      LLM_API_KEY: '',
      EMBED_MODEL: 'nomic-embed-text',
      EMBED_DIM: 768,
      LLM_PRICE_IN_PER_1K: 0,
      LLM_PRICE_OUT_PER_1K: 0,
      AGENT_MAX_STEPS: 8,
      AGENT_MAX_TOKENS: 60000,
      AGENT_STEP_TIMEOUT_MS: 120000,
      AGENT_RUN_TIMEOUT_MS: 900000,
      AGENT_TOOL_RESULT_MAX_CHARS: 4000,
      AGENT_TEMPERATURE: 0.2,
      AGENT_MIN_CONFIDENCE: 0.6,
      CONSUMER_BATCH_SIZE: 50,
      CONSUMER_MAX_ATTEMPTS: 5,
      CONSUMER_MAX_ATTEMPTS_AGENT: 8,
      CONSUMER_POLL_INTERVAL_MS: 2000,
      EVENTS_RETENTION_DAYS: 30,
      PG_IDLE_IN_TX_TIMEOUT_MS: 60000,
      PG_STATEMENT_TIMEOUT_MS: 30000,
      RECONCILE_CRON: '*/5 * * * *',
      RECONCILE_GRACE_SECONDS: 120,
      RECONCILE_RUN_TIMEOUT_SECONDS: 600,
    });
  });

  it('coerces numeric strings and accepts a grace of zero', () => {
    const config = loadConfig({
      ...requiredVars,
      AGENT_MAX_STEPS: '12',
      AGENT_TEMPERATURE: '0',
      RECONCILE_GRACE_SECONDS: '0',
    });

    expect(config.AGENT_MAX_STEPS).toBe(12);
    expect(config.AGENT_TEMPERATURE).toBe(0);
    expect(config.RECONCILE_GRACE_SECONDS).toBe(0);
  });

  it('reads API_PORT and API_HOST', () => {
    const config = loadConfig({ ...requiredVars, API_PORT: '8080', API_HOST: '127.0.0.1' });

    expect(config.API_PORT).toBe(8080);
    expect(config.API_HOST).toBe('127.0.0.1');
  });

  it.each(['0', '65536', '80.5', 'http'])('rejects API_PORT=%s', (value) => {
    const error = captureError(() => loadConfig({ ...requiredVars, API_PORT: value }));

    expect(error.issues.map((issue) => issue.variable)).toEqual(['API_PORT']);
  });

  it('ignores a shell-provided HOST', () => {
    const config = loadConfig({ ...requiredVars, HOST: 'my-laptop.local' });

    expect(config.API_HOST).toBe('0.0.0.0');
    expect(config).not.toHaveProperty('HOST');
  });

  it('rejects an empty API_HOST', () => {
    const error = captureError(() => loadConfig({ ...requiredVars, API_HOST: ' ' }));

    expect(error.issues.map((issue) => issue.variable)).toEqual(['API_HOST']);
  });

  it('ignores variables outside the schema', () => {
    const config = loadConfig({ ...requiredVars, PATH: '/usr/bin' });

    expect(config).not.toHaveProperty('PATH');
  });

  it('reports every missing required variable at once', () => {
    const error = captureError(() => loadConfig({}));

    expect(error.issues.map((issue) => issue.variable).sort()).toEqual([
      'ADMIN_API_KEY',
      'MCP_DATABASE_URL',
      'MCP_DB_PASSWORD',
      'WEBHOOK_SIGNING_SECRET',
    ]);
    expect(error.issues.every((issue) => issue.message === 'is required')).toBe(true);
    expect(error.message).toContain('  - ADMIN_API_KEY: is required');
  });

  it('reports invalid values without echoing them', () => {
    const error = captureError(() =>
      loadConfig({
        ...requiredVars,
        DATABASE_URL: 'mysql://user:super-secret@localhost/db',
        AGENT_MAX_STEPS: 'eight',
        AGENT_MIN_CONFIDENCE: '1.5',
        EMBED_DIM: '0',
        RECONCILE_CRON: 'every minute',
      }),
    );

    expect(error.issues.map((issue) => issue.variable).sort()).toEqual([
      'AGENT_MAX_STEPS',
      'AGENT_MIN_CONFIDENCE',
      'DATABASE_URL',
      'EMBED_DIM',
      'RECONCILE_CRON',
    ]);
    expect(error.message).not.toContain('super-secret');
  });

  it('rejects non-integer counts', () => {
    const error = captureError(() => loadConfig({ ...requiredVars, CONSUMER_BATCH_SIZE: '2.5' }));

    expect(error.issues.map((issue) => issue.variable)).toEqual(['CONSUMER_BATCH_SIZE']);
  });

  it('rejects an MCP_DATABASE_URL whose password differs from MCP_DB_PASSWORD', () => {
    const error = captureError(() =>
      loadConfig({
        ...requiredVars,
        MCP_DATABASE_URL: 'postgres://mcp_readonly:other@localhost:5432/ledger',
      }),
    );

    expect(error.issues).toEqual([
      { variable: 'MCP_DATABASE_URL', message: 'password must equal MCP_DB_PASSWORD' },
    ]);
  });

  describe('MCP password consistency', () => {
    // Raw password -> percent-encoded form used in MCP_DATABASE_URL.
    it.each([
      ['$', 'pa$$word', 'pa%24%24word'],
      ["'", "it's", 'it%27s'],
      ['@', 'user@host', 'user%40host'],
      ['%', '100%sure', '100%25sure'],
      ["$, ', @ and %", "a$b'c@d%e", 'a%24b%27c%40d%25e'],
    ])('accepts a password containing %s when it is percent-encoded', (_chars, raw, encoded) => {
      const config = loadConfig({
        ...requiredVars,
        MCP_DB_PASSWORD: raw,
        MCP_DATABASE_URL: `postgres://mcp_readonly:${encoded}@localhost:5432/ledger`,
      });

      expect(config.MCP_DB_PASSWORD).toBe(raw);
    });

    it("accepts $ and ' left unencoded, since they are valid in the userinfo", () => {
      const config = loadConfig({
        ...requiredVars,
        MCP_DB_PASSWORD: "it's$ecret",
        MCP_DATABASE_URL: "postgres://mcp_readonly:it's$ecret@localhost:5432/ledger",
      });

      expect(config.MCP_DB_PASSWORD).toBe("it's$ecret");
    });

    it('does not decode MCP_DB_PASSWORD itself', () => {
      const error = captureError(() =>
        loadConfig({
          ...requiredVars,
          MCP_DB_PASSWORD: 'a%40b',
          MCP_DATABASE_URL: 'postgres://mcp_readonly:a%40b@localhost:5432/ledger',
        }),
      );

      expect(error.issues).toEqual([
        { variable: 'MCP_DATABASE_URL', message: 'password must equal MCP_DB_PASSWORD' },
      ]);
    });

    it('reports malformed percent-encoding instead of crashing', () => {
      const error = captureError(() =>
        loadConfig({
          ...requiredVars,
          MCP_DB_PASSWORD: '100%sure',
          MCP_DATABASE_URL: 'postgres://mcp_readonly:100%sure@localhost:5432/ledger',
        }),
      );

      expect(error.issues).toEqual([
        {
          variable: 'MCP_DATABASE_URL',
          message: 'password has invalid percent-encoding (encode % as %25)',
        },
      ]);
    });
  });
});
