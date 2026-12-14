"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function TrafficTracker() {
  const pathname = usePathname();
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname === lastTrackedPath.current) return;
    
    // Ignore admin routes from stats
    if (pathname.startsWith("/admin")) return;
    
    // Where the visitor came from (e.g. Google) only matters on the first page they open
    const referrer = lastTrackedPath.current === null ? document.referrer : undefined;
    lastTrackedPath.current = pathname;

    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, referrer }),
    }).catch(() => {
      // Fail silently
    });
  }, [pathname]);

  return null;
}
