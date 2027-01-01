/** Price in minor units to display text. */
export function formatPrice(cents: number | null, currency: string | null): string {
  if (cents === null) return "—";
  if (cents === 0) return "Free";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD" }).format(cents / 100);
}

/** "2027-03-18" to "Mar 18, 2027". */
export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatRange(start: string, end: string): string {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${sameYear ? formatDate(start).replace(/, \d{4}$/, "") : formatDate(start)} to ${formatDate(end)}`;
}
