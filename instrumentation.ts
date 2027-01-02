/** Next.js calls this once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV !== "production" || !process.env.DATABASE_URL) return;
    if (process.env.RECORDER_OFF === "true") return;
    const { startRecorder } = await import("./lib/recorder/schedule");
    startRecorder();
  }
}
