/** Plan limits / entitlements. Free tracks one game; Pro is unlimited. */
export const FREE_TRACK_LIMIT = 1;

/**
 * Whether Pro can be bought. Off by default, which shows Pro as coming soon and closes
 * the checkout route. Set PRO_ON_SALE="true" in .env and restart the app to sell it.
 */
export function proOnSale(): boolean {
  return (
    process.env.PRO_ON_SALE === "true" &&
    Boolean(process.env.POLAR_ACCESS_TOKEN && process.env.POLAR_PRODUCT_ID)
  );
}
