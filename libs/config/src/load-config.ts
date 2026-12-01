import { type AppConfig, configSchema } from './config.schema';

export interface ConfigIssue {
  variable: string;
  message: string;
}

export class ConfigError extends Error {
  constructor(readonly issues: readonly ConfigIssue[]) {
    super(
      [
        'Invalid environment configuration:',
        ...issues.map((issue) => `  - ${issue.variable}: ${issue.message}`),
      ].join('\n'),
    );
    this.name = 'ConfigError';
  }
}

/**
 * Parses and validates the environment once. Throws a ConfigError listing every invalid
 * variable. Values are never included in the error, since some of them are secrets.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = configSchema.safeParse(env);
  if (result.success) {
    return result.data;
  }
  const issues = result.error.issues.map((issue): ConfigIssue => {
    const variable = issue.path.map(String).join('.');
    const message = env[variable] === undefined ? 'is required' : issue.message;
    return { variable, message };
  });
  throw new ConfigError(issues);
}
