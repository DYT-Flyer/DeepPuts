/**
 * Sorts Gemini failures into "every request will fail until someone acts"
 * (billing, limits, key, model) and "this one request failed".
 */
export class GeminiError extends Error {
  constructor(
    message: string,
    /** True if further requests would fail too, so the caller should stop. */
    readonly blocksAll: boolean,
    /** True if the model replied, but unusably. Retrying costs money, so it is limited. */
    readonly badResponse = false,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

function detailFrom(message: string): string {
  let text = message;
  try {
    text = JSON.parse(message)?.error?.message ?? message;
  } catch { /* not JSON */ }
  // Never store anything that looks like an API key
  return text.replace(/AIza[\w-]+/g, "[key]").replace(/([?&]key=)[^&\s]+/g, "$1[key]").replace(/\s+/g, " ").trim().slice(0, 300);
}

export function toGeminiError(err: unknown): GeminiError {
  if (err instanceof GeminiError) return err;
  const message = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: unknown } | null)?.status;
  const detail = detailFrom(message);

  if (message.includes("GEMINI_API_KEY is not set")) return new GeminiError("No Gemini API key is set", true);
  if (status === 429) return new GeminiError(`Gemini usage limit reached or credit used up: ${detail}`, true);
  if (status === 401 || status === 403 || (status === 400 && /api key|billing|precondition/i.test(message))) {
    return new GeminiError(`Gemini refused access (key, billing or permissions): ${detail}`, true);
  }
  if (status === 404) return new GeminiError(`Gemini model not available: ${detail}`, true);
  return new GeminiError(`Gemini request failed: ${detail}`, false);
}
