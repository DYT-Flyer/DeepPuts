import Link from "next/link";
import { Lock } from "lucide-react";

/** Stands in for a card whose content the server withheld from a non-Pro viewer. */
export function LockedCard({ loggedIn, className = "" }: { loggedIn?: boolean; className?: string }) {
  return (
    <div
      className={`rounded-xl px-4 py-4 relative overflow-hidden ${className}`}
      style={{ background: "var(--surface)", border: "1px solid var(--border)", minHeight: "136px" }}
    >
      {/* Placeholder lines only: there is no real content underneath */}
      <div aria-hidden="true" className="space-y-3" style={{ filter: "blur(4px)", opacity: 0.5 }}>
        {["70%", "95%", "85%", "40%"].map(width => (
          <div key={width} className="h-3 rounded" style={{ width, background: "var(--surface-2)" }} />
        ))}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
        <Lock size={14} style={{ color: "var(--text-3)" }} />
        <UnlockPrompt loggedIn={loggedIn} />
      </div>
    </div>
  );
}

export function UnlockPrompt({ loggedIn }: { loggedIn?: boolean }) {
  return (
    <>
      <p className="text-xs" style={{ color: "var(--text-2)" }}>
        {loggedIn ? "PRO members only" : "Sign in for full access"}
      </p>
      <Link
        href={loggedIn ? "/pricing" : "/login"}
        className="text-xs px-3 py-1.5 rounded-lg font-medium"
        style={{ background: "#f43f5e", color: "#fff" }}
      >
        {loggedIn ? "Upgrade to PRO" : "Sign In"}
      </Link>
    </>
  );
}
