import type { QueryResult, QueryResultRow } from 'pg';

/** Anything that runs a parameterized query: a Pool or a client inside a transaction. */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>>;
}
