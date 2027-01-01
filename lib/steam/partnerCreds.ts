import { PartnerCredentials } from "./partnerClient";
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";

/**
 * The signed-in user's own encrypted Steamworks key, or null so the app degrades to
 * public-only data. There is deliberately no server-wide fallback key: this site is public,
 * so one would show its owner's revenue to every visitor.
 * Server-side only — never import from a client component.
 */
export async function resolvePartnerCreds(
  userId?: string | null,
): Promise<PartnerCredentials | null> {
  if (!userId) return null;
  const cred = await prisma.partnerCredential.findUnique({ where: { userId } });
  return cred ? { webApiKey: decryptSecret(cred) } : null;
}
