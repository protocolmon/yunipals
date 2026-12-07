// Conservative standard-tier estimates, separate from provider billing.
// Pricing checked 2026-12-07:
// https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst
// https://developers.openai.com/api/docs/models/gpt-6.1-sol
const tokens = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= 10000000;
export function estimatedImageMicrousd(value: unknown): number | null {
  const usage = value as
    | {
        input_tokens?: number;
        output_tokens?: number;
        input_tokens_details?: { text_tokens?: number; image_tokens?: number };
      }
    | undefined;
  if (!usage || !tokens(usage.input_tokens) || !tokens(usage.output_tokens))
    return null;
  const text = usage.input_tokens_details?.text_tokens;
  // Treat unclassified input as image tokens; never assume a cache discount.
  const textTokens = tokens(text) && text <= usage.input_tokens ? text : 0;
  return (
    textTokens * 5 +
    (usage.input_tokens - textTokens) * 8 +
    usage.output_tokens * 30
  );
}
export function estimatedRefereeMicrousd(value: unknown): number | null {
  const usage = value as
    | { input_tokens?: number; output_tokens?: number }
    | undefined;
  if (!usage || !tokens(usage.input_tokens) || !tokens(usage.output_tokens))
    return null;
  // Includes the higher cache-write price. Output includes reasoning tokens.
  return Math.ceil(usage.input_tokens * 2.5 + usage.output_tokens * 10);
}
