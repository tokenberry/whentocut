"use client";

import { FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { parseAppid } from "@/lib/appid";

export default function AnalyzeForm() {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(e: FormEvent) {
    e.preventDefault();
    const appid = parseAppid(value);
    if (!appid) {
      setError("That isn't a Steam store link or app ID. A link looks like store.steampowered.com/app/1145360.");
      return;
    }
    startTransition(() => router.push(`/dashboard/${appid}`));
  }

  return (
    <form onSubmit={submit} className="analyze" noValidate>
      <label htmlFor="game">Steam store link or app ID</label>
      <div className="analyze-row">
        <input
          id="game"
          type="text"
          autoComplete="off"
          placeholder="store.steampowered.com/app/1145360"
          value={value}
          aria-invalid={error !== null}
          aria-describedby={error ? "game-error" : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
        <button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Check my game"}
        </button>
      </div>
      {error && (
        <p className="error" id="game-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
