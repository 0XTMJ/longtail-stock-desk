/**
 * Warm the slow, cached universe-wide aggregates (/consistency's dispersion, source bias and weekend scoreboard)
 * right after the server starts, so the first visitor after a deploy doesn't wait on them. It requests the page
 * itself, which starts those queries; the page answers at once and the queries fill the cache in the background.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const port = process.env.PORT ?? "3071";
  setTimeout(() => {
    fetch(`http://127.0.0.1:${port}/consistency`, { signal: AbortSignal.timeout(60_000) }).catch(() => {});
  }, 3000);
}
