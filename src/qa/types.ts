export type Level = 'pass' | 'warn' | 'fail';
export type Check = { id: string; level: Level; message: string; value?: number | string; limit?: number | string; hint?: string;
  /** Index of the scene it talks about, 0 = hook. */
  scene?: number };
export type Report = { status: Level; checks: Check[] };

export const summarise = (checks: Check[]): Report => ({
  status: checks.some((c) => c.level === 'fail') ? 'fail' : checks.some((c) => c.level === 'warn') ? 'warn' : 'pass',
  checks,
});
