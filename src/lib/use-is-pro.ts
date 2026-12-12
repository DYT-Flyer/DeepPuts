"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

/**
 * Whether the signed-in user is Pro right now, or null while loading.
 * Asks the server because the tier in the session is only set at sign-in.
 */
export function useIsPro(): boolean | null {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const [isPro, setIsPro] = useState<boolean | null>(null);

  useEffect(() => {
    if (status === "loading") return;
    if (!userId) { setIsPro(false); return; }
    let cancelled = false;
    setIsPro(null);
    fetch("/api/user/me", { cache: "no-store" })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error("Could not load plan"))))
      .then(user => { if (!cancelled) setIsPro(user.tier === "PRO"); })
      // Checkout re-checks the plan, so showing the free view here is safe
      .catch(() => { if (!cancelled) setIsPro(false); });
    return () => { cancelled = true; };
  }, [status, userId]);

  return isPro;
}
