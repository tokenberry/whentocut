import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: { partnerCredential: { findUnique: async () => null } } }));

import { resolvePartnerCreds } from "./partnerCreds";

afterEach(() => vi.unstubAllEnvs());

it("never falls back to a server-wide key", async () => {
  vi.stubEnv("STEAMWORKS_FINANCIAL_KEY", "SERVERKEY_0123456789ABCD");
  vi.stubEnv("STEAMWORKS_PARTNER_KEY", "SERVERKEY_0123456789ABCD");
  expect(await resolvePartnerCreds(null)).toBeNull();
  expect(await resolvePartnerCreds("user-without-key")).toBeNull();
});
