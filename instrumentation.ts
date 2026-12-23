/** Runs once when the server starts: start the background publisher (schedules + auto-retry). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // `next build` must never touch the live database.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { startWorker } = await import("./lib/worker");
  startWorker();
}
