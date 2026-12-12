export const SECTORS = [
  "Technology", "Healthcare", "Energy", "Financials", "Consumer", "Industrials",
  "Materials", "Utilities", "Real Estate", "Crypto", "Macro",
] as const;

export function findSector(name: string): string | null {
  return SECTORS.find(s => s.toLowerCase() === name.toLowerCase()) ?? null;
}
