/**
 * Saved with each day's advice, so advice from different rules is never mixed when it is compared
 * with what happened. Raise it by one whenever the same inputs can give different advice.
 * version.test.ts fails when that happens without a new number.
 */
export const ADVICE_VERSION = 1;
