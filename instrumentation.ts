export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { ensureQueue } = await import("./lib/queue")
    const { ensureLibraryFolders } = await import("./lib/local-library")
    ensureLibraryFolders()
    ensureQueue()
  }
}
