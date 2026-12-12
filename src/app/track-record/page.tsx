import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { Nav } from "@/components/nav";
import { ConvictionBadge } from "@/components/conviction-badge";
import { HORIZONS, type Horizon } from "@/lib/performance/history";
import { canSeeTrackRecord } from "@/lib/performance/visibility";
import { MAX_TICKERS_PER_THESIS } from "@/lib/performance/update";
import { getTrackRecord, SCORE_BANDS, summarize, type HorizonStats, type TrackedThesis } from "@/lib/performance/track-record";

export const metadata: Metadata = {
  title: "Track Record — DeepPuts",
  description: "How every DeepPuts bear thesis performed after 1, 5 and 30 days, including the misses, compared with the S&P 500.",
};

const PAGE_SIZE = 25;
const SORTS = { recent: "Most recent", hits: "Biggest drops", misses: "Biggest misses" } as const;
type Sort = keyof typeof SORTS;

const dayLabel = (d: Horizon) => `${d} day${d === 1 ? "" : "s"}`;

function href(days: Horizon, sort: Sort, page = 1) {
  return `/track-record?days=${days}&sort=${sort}${page > 1 ? `&page=${page}` : ""}`;
}

export default async function TrackRecordPage({ searchParams }: {
  searchParams: Promise<{ days?: string; sort?: string; page?: string }>;
}) {
  const session = await auth();
  if (!canSeeTrackRecord(session?.user)) notFound();
  const [params, record] = await Promise.all([searchParams, getTrackRecord()]);
  const days = HORIZONS.find(h => String(h) === params.days) ?? 30;
  const sort: Sort = params.sort === "hits" || params.sort === "misses" ? params.sort : "recent";

  const measured = record.theses.filter(t => t.outcomes[days]);
  const outcomesOf = (list: TrackedThesis[]) => list.map(t => t.outcomes[days]!);
  const stats = summarize(outcomesOf(measured));

  // Only finished theses are listed; newer ones are still what Pro members pay for
  const listed = measured.filter(t => t.outcomes[30]);
  if (sort !== "recent") {
    const direction = sort === "hits" ? 1 : -1;
    listed.sort((a, b) => direction * (a.outcomes[days]!.stock - b.outcomes[days]!.stock));
  }
  const pages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, parseInt(params.page ?? "1", 10) || 1));
  const rows = listed.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <Nav userEmail={session?.user?.email} userName={session?.user?.name} />

      <main className="max-w-5xl mx-auto px-6 py-8">
        <h1 className="text-xl font-semibold tracking-tight" style={{ color: "var(--text)" }}>Track Record</h1>
        <p className="text-sm mt-1 max-w-2xl" style={{ color: "var(--text-2)" }}>
          What happened to the stock after every bear thesis scored 5 or higher, including the ones we got wrong.
        </p>

        <div className="flex items-center gap-2 my-6" role="group" aria-label="Time after the thesis was posted">
          {HORIZONS.map(h => <Tab key={h} href={href(h, sort)} active={h === days}>After {dayLabel(h)}</Tab>)}
        </div>

        {!stats ? (
          <Panel>
            <p className="text-sm text-center py-10" style={{ color: "var(--text-2)" }}>
              We&apos;re still collecting prices. Results will appear here soon.
            </p>
          </Panel>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Stat label="Stock fell" value={`${stats.fellPct.toFixed(0)}%`} note={`of ${stats.count.toLocaleString("en-US")} theses`} />
              <Stat label="Did worse than S&P 500" value={`${stats.beatMarketPct.toFixed(0)}%`} note={`of ${stats.count.toLocaleString("en-US")} theses`} />
              <Stat label="Typical move" value={<Change value={stats.median} />} note="median thesis" />
              <Stat label="Average move" value={<Change value={stats.average} />} note={<>S&amp;P 500: {signed(stats.spyAverage)}</>} />
            </div>

            <Heading>Do higher scores do better?</Heading>
            <Panel>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs" style={{ color: "var(--text-3)" }}>
                    <Th>Score</Th><Th right>Theses</Th><Th right>Stock fell</Th>
                    <Th right hideOnPhone>Worse than S&amp;P 500</Th><Th right>Typical move</Th>
                  </tr>
                </thead>
                <tbody>
                  {SCORE_BANDS.map(band => (
                    <BandRow key={band.label} label={band.label}
                      stats={summarize(outcomesOf(measured.filter(t => t.score >= band.min && t.score <= band.max)))} />
                  ))}
                </tbody>
              </table>
            </Panel>

            <div className="flex items-end justify-between flex-wrap gap-3">
              <Heading>Every finished thesis</Heading>
              <div className="flex items-center gap-2 mb-3">
                {(Object.keys(SORTS) as Sort[]).map(s => <Tab key={s} href={href(days, s)} active={s === sort}>{SORTS[s]}</Tab>)}
              </div>
            </div>
            <Panel>
              {rows.length === 0 ? (
                <p className="text-sm text-center py-8" style={{ color: "var(--text-2)" }}>No thesis has reached 30 days yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs" style={{ color: "var(--text-3)" }}>
                      <Th>Thesis</Th><Th right>Stock</Th><Th right hideOnPhone>S&amp;P 500</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(t => (
                      <tr key={t.id} style={{ borderTop: "1px solid var(--border)" }}>
                        <td className="py-3 pr-4">
                          <div className="flex items-start gap-3">
                            <ConvictionBadge score={t.score} size="sm" />
                            <div className="min-w-0">
                              <Link href={`/opportunity/${t.id}`} className="line-clamp-2 leading-snug hover:underline" style={{ color: "var(--text)" }}>
                                {t.headline}
                              </Link>
                              <p className="text-xs mt-1" style={{ color: "var(--text-3)" }}>
                                <span className="font-mono">{t.tickers.join(", ")}</span>
                                {" · "}
                                {new Date(t.postedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" })}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 text-right font-mono font-semibold align-top whitespace-nowrap"><Change value={t.outcomes[days]!.stock} /></td>
                        <td className="py-3 pl-4 text-right font-mono align-top whitespace-nowrap hidden sm:table-cell" style={{ color: "var(--text-2)" }}>{signed(t.outcomes[days]!.spy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
            {pages > 1 && (
              <div className="flex items-center justify-center gap-4 mt-4 text-xs" style={{ color: "var(--text-3)" }}>
                {page > 1 && <Tab href={href(days, sort, page - 1)}>Previous</Tab>}
                <span>Page {page} of {pages}</span>
                {page < pages && <Tab href={href(days, sort, page + 1)}>Next</Tab>}
              </div>
            )}
          </>
        )}

        <Heading>How we measure this</Heading>
        <ul className="list-disc pl-5 space-y-1.5 text-sm" style={{ color: "var(--text-2)" }}>
          <li>The starting price is the close of the first trading day that opens after the thesis was posted. Any drop before that isn&apos;t counted. Other pages count from the article date instead, so their numbers can differ.</li>
          <li>Results use the closing price 1, 5 and 30 calendar days later, or the next trading day if the market was closed.</li>
          <li>A thesis that names several stocks counts once, using the average of up to {MAX_TICKERS_PER_THESIS} of them.</li>
          <li>Newer theses count in the 1 and 5 day results right away, and join the list once 30 days have passed.</li>
          {record.checked < record.total && (
            <li>We&apos;ve checked {record.checked.toLocaleString("en-US")} of {record.total.toLocaleString("en-US")} theses so far. The rest are being added.</li>
          )}
          {record.noPrice > 0 && (
            <li>{record.noPrice.toLocaleString("en-US")} {record.noPrice === 1 ? "thesis is" : "theses are"} left out because no price was available, for example if the stock was delisted.</li>
          )}
          <li>These are price changes, not trading profits. They leave out dividends, borrowing fees, option prices and trading costs. Past results don&apos;t predict future ones.</li>
        </ul>
      </main>
    </div>
  );
}

function signed(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${(rounded || 0).toFixed(1)}%`;
}

function Change({ value }: { value: number }) {
  const rounded = Math.round(value * 10) / 10;
  return <span style={{ color: rounded < 0 ? "#f43f5e" : rounded > 0 ? "#34d399" : "var(--text-2)" }}>{signed(value)}</span>;
}

function BandRow({ label, stats }: { label: string; stats: HorizonStats | null }) {
  return (
    <tr style={{ borderTop: "1px solid var(--border)", color: "var(--text)" }}>
      <td className="py-3 font-mono whitespace-nowrap">{label}</td>
      <td className="py-3 text-right font-mono" style={{ color: "var(--text-2)" }}>{stats?.count.toLocaleString("en-US") ?? 0}</td>
      <td className="py-3 text-right font-mono">{stats ? `${stats.fellPct.toFixed(0)}%` : "—"}</td>
      <td className="py-3 text-right font-mono hidden sm:table-cell">{stats ? `${stats.beatMarketPct.toFixed(0)}%` : "—"}</td>
      <td className="py-3 text-right font-mono font-semibold">{stats ? <Change value={stats.median} /> : "—"}</td>
    </tr>
  );
}

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note: React.ReactNode }) {
  return (
    <Panel>
      <p className="text-xs" style={{ color: "var(--text-2)" }}>{label}</p>
      <p className="text-2xl font-bold font-mono mt-1" style={{ color: "#fff" }}>{value}</p>
      <p className="text-xs mt-1" style={{ color: "var(--text-3)" }}>{note}</p>
    </Panel>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl p-4" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>{children}</div>;
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xs font-semibold uppercase tracking-widest mt-10 mb-3" style={{ color: "var(--text-2)" }}>{children}</h2>;
}

function Th({ children, right, hideOnPhone }: { children: React.ReactNode; right?: boolean; hideOnPhone?: boolean }) {
  return <th className={`pb-2 font-medium ${right ? "text-right" : "text-left"} ${hideOnPhone ? "hidden sm:table-cell" : ""}`}>{children}</th>;
}

function Tab({ href, active, children }: { href: string; active?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={active ? "true" : undefined}
      className="text-xs px-3 py-1.5 rounded-lg whitespace-nowrap"
      style={{
        background: active ? "rgba(255,255,255,0.08)" : "var(--surface)",
        border: `1px solid ${active ? "var(--border-hover)" : "var(--border)"}`,
        color: active ? "var(--text)" : "var(--text-2)",
      }}>
      {children}
    </Link>
  );
}
