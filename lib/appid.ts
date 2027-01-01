/** Parse a Steam appid from a raw number or a store URL. */
export function parseAppid(input: string): number | null {
  const trimmed = input.trim();
  const candidate = trimmed.match(/\/app\/(\d+)/)?.[1] ?? trimmed;
  if (!/^\d+$/.test(candidate)) return null;
  const n = Number(candidate);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
