import { createLogger } from '@ledger-agent/observability';

// stdout is reserved for the MCP stdio protocol, so logs go to stderr.
const logger = createLogger({ name: 'mcp', destination: 'stderr' });

// TODO(slice 3): read-only MCP server over stdio (plan section 14).
logger.info('mcp server stub: no tools registered yet; exiting');
