"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";

/** Play / Resume actions. The resume check is a small API call, not the city index. */
export function StartPanel() {
  const router = useRouter();
  const [resumable, setResumable] = useState<{ round: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.current().then(
      (g) => alive && g.status !== "complete" && setResumable({ round: g.current.number }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const play = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.start();
      router.push("/play");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't start a game. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={play} disabled={busy} className="btn-primary min-h-12 px-6 text-base">
          {busy ? "Starting…" : "Play World"}
        </button>
        {resumable && (
          <Link href="/play" className="btn-secondary min-h-12 px-6 text-base">
            Resume game · round {resumable.round}
          </Link>
        )}
      </div>
      <p className="text-sm text-ink-soft">Five cities. Untimed. No account needed.</p>
      {error && (
        <p role="alert" className="text-sm text-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}
