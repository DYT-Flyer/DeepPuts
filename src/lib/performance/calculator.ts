export type ThesisStatus = "pending" | "confirmed" | "invalidated" | "mixed" | "expired";

export function computeThesisStatus(
  pubPrice: number | null,
  currentPrice: number | null,
  catalystDate: string | null,
): ThesisStatus {
  if (!pubPrice || !currentPrice) return "pending";
  const pctChange = ((currentPrice - pubPrice) / pubPrice) * 100;

  if (catalystDate) {
    const daysSince = (Date.now() - new Date(catalystDate).getTime()) / 86_400_000;
    if (daysSince > 30 && pctChange > -5) return "expired";
  }

  if (pctChange < -15) return "confirmed";
  if (pctChange < -5) return "mixed";
  if (pctChange > 15) return "invalidated";
  return "pending";
}

export const STATUS_LABELS: Record<ThesisStatus, string> = {
  confirmed: "Confirmed",
  invalidated: "Invalidated",
  mixed: "Mixed",
  pending: "Pending",
  expired: "Expired",
};
