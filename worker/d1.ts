/** The small part of the Cloudflare D1 API the Worker uses. Real D1 and `testDb()` both satisfy it. */
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt
  run(): Promise<{ success: boolean; meta: { changes: number } }>
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
}

export interface D1 {
  prepare(sql: string): D1Stmt
  batch(statements: D1Stmt[]): Promise<unknown[]>
}
