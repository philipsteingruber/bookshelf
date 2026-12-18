/**
 * Terminal handler for a script's `main()` promise: logs the error and sets a non-zero exit code, so the
 * cron log's "Finished with exit code" line reflects the crash. Chain `.finally(() => prisma.$disconnect())`
 * after it so the process can still exit.
 */
export function exitOnError(err: unknown): void {
  console.error(err);
  process.exitCode = 1;
}
