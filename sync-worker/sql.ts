/** The one thing the rules need of a database: Durable Objects have it, and Node's SQLite in tests. */
export type SqlValue = string | number | null | ArrayBuffer;
export type Sql = (query: string, ...values: SqlValue[]) => Record<string, unknown>[];
