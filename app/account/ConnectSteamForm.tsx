"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ConnectSteamForm({ connected }: { connected: boolean }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();

  async function connect() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webApiKey: key }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setKey("");
      router.refresh();
    } catch (e) {
      setErr(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setErr(null);
    try {
      await fetch("/api/connect", { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (connected) {
    return (
      <div>
        <p className="sale-yes">✓ Steamworks key connected.</p>
        <button className="link-btn" onClick={disconnect} disabled={busy}>
          {busy ? "…" : "Disconnect"}
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className="muted">
        Connect a Steamworks financial key to see your own sales and wishlists on your games&apos;
        dashboards. In Steamworks, an admin opens Users &amp; Permissions, then Manage Groups, and
        creates a Financial API Group. The key is on that group&apos;s page. It can read sales for every
        game on your partner account. It is stored encrypted and only used for your account.
      </p>
      <div className="row">
        <input
          type="text"
          aria-label="Steamworks Web API key"
          autoComplete="off"
          placeholder="Steamworks Web API key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <button onClick={connect} disabled={busy || key.trim().length < 16}>
          {busy ? "Validating…" : "Connect"}
        </button>
      </div>
      {err && <p className="error">{err}</p>}
    </div>
  );
}
