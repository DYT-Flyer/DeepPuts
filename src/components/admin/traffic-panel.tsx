"use client";

import { useState } from "react";
import { Activity, RefreshCw } from "lucide-react";

export interface TrafficAdminData {
  stats: {
    visitorsToday: number;
    visitors7d: number;
    visitors30d: number;
    views30d: number;
    members30d: number;
    botViews30d: number;
    allTimeViews: number;
  };
  visitorsSince: string | null;
  days: Array<{ date: string; views: number; visitors: number }>;
  topPages: Array<{ path: string; views: number; visitors: number }>;
  referrers: Array<{ host: string; visitors: number }>;
}

const BAR = "#3b82f6"; // checked for contrast on the light and dark surfaces
const fmt = (v: number) => v.toLocaleString("en-US");
const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const card = { background: "var(--surface)", border: "1px solid var(--border)" };

export function TrafficPanel({ data, loading, error, onRefresh }: {
  data: TrafficAdminData | null; loading: boolean; error: string | null; onRefresh: () => void;
}) {
  const s = data?.stats;
  const show = (v: number | undefined) => (loading || v === undefined ? "—" : fmt(v));

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--text-3)" }}>
          Website Traffic
        </h2>
        <div className="flex items-center gap-3">
          {error && <span className="text-xs text-red-500 font-medium">Error: {error}</span>}
          <button onClick={onRefresh} className="text-xs flex items-center gap-1.5 transition-colors"
            style={{ color: "var(--text-3)", background: "none", border: "none", cursor: "pointer" }}>
            <RefreshCw size={11} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
        <Tile label="Visitors today" note="since midnight UTC" value={show(s?.visitorsToday)} />
        <Tile label="Visitors" note="last 7 days" value={show(s?.visitors7d)} />
        <Tile label="Visitors" note="last 30 days" value={show(s?.visitors30d)} />
        <Tile label="Page views" note="last 30 days" value={show(s?.views30d)} />
      </div>
      <p className="text-xs mb-6 leading-relaxed" style={{ color: "var(--text-3)" }}>
        People only: search engine and other bot visits{s ? ` (${fmt(s.botViews30d)} in 30 days)` : ""} and your own admin visits are left out.
        {" "}A visitor is counted once per day, so someone who comes back on 3 days counts 3 times.
        {s ? ` ${fmt(s.members30d)} signed-in member${s.members30d === 1 ? "" : "s"} visited in the last 30 days. ${fmt(s.allTimeViews)} page views by people all time.` : ""}
      </p>

      <div className="rounded-xl p-5 mb-6" style={card}>
        <div className="flex items-baseline justify-between mb-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-2)" }}>Visitors per day</p>
          <p className="text-xs" style={{ color: "var(--text-3)" }}>last 30 days, UTC</p>
        </div>
        {loading || !data ? (
          <div className="h-40 rounded animate-pulse" style={{ background: "var(--surface-2)" }} />
        ) : (
          <DailyChart days={data.days} since={data.visitorsSince} />
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2">
          <Table
            title="Top pages, last 30 days"
            loading={loading}
            head={["Page", "Visitors", "Views"]}
            rows={data?.topPages.map(p => [p.path, fmt(p.visitors), fmt(p.views)]) ?? []}
            empty="No page views in the last 30 days"
          />
        </div>
        <Table
          title="Came from, last 30 days"
          loading={loading}
          head={["Site", "Visitors"]}
          rows={data?.referrers.map(r => [r.host, fmt(r.visitors)]) ?? []}
          empty="No visits from other sites yet"
        />
      </div>
    </div>
  );
}

function Tile({ label, note, value }: { label: string; note: string; value: string }) {
  return (
    <div className="px-4 py-3 rounded-xl" style={card}>
      <p className="text-xs font-medium" style={{ color: "var(--text-2)" }}>{label}</p>
      <p className="text-xs" style={{ color: "var(--text-3)" }}>{note}</p>
      <p className="text-2xl font-bold font-mono mt-2" style={{ color: "var(--text)" }}>{value}</p>
    </div>
  );
}

function DailyChart({ days, since }: { days: TrafficAdminData["days"]; since: string | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const startDay = since?.slice(0, 10) ?? null;
  const counted = (date: string) => startDay !== null && date >= startDay;
  const max = Math.max(1, ...days.map(d => d.visitors));
  const h = days[hover ?? -1];

  if (!startDay) {
    return (
      <div className="h-40 flex flex-col items-center justify-center text-center">
        <Activity size={20} style={{ color: "var(--text-3)", marginBottom: 8 }} />
        <p className="text-xs" style={{ color: "var(--text-3)" }}>Visitor counting starts with the next visit.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex gap-3">
        {/* y axis: the top value and zero */}
        <div className="flex flex-col justify-between text-right text-[10px] font-mono h-40" style={{ color: "var(--text-3)" }}>
          <span>{fmt(max)}</span>
          <span>0</span>
        </div>
        <div className="relative flex-1 h-40" onMouseLeave={() => setHover(null)}>
          <div className="absolute inset-x-0 top-0 border-t border-dashed" style={{ borderColor: "var(--border)" }} />
          <div className="absolute inset-x-0 bottom-0 border-t" style={{ borderColor: "var(--border-hover)" }} />
          <div className="absolute inset-0 flex items-end" style={{ gap: 2 }} role="img"
            aria-label={`Visitors per day for the last ${days.length} days, from ${dayLabel(days[0].date)} to ${dayLabel(days[days.length - 1].date)}`}>
            {days.map((d, i) => (
              // The whole column is the hover target, not just the bar
              <div key={d.date} className="flex-1 h-full flex items-end cursor-default"
                onMouseEnter={() => setHover(i)}>
                {counted(d.date) ? (
                  <div className="w-full" style={{
                    height: d.visitors ? `${Math.max(2, (d.visitors / max) * 100)}%` : 0,
                    background: BAR,
                    borderRadius: "4px 4px 0 0",
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }} />
                ) : null}
              </div>
            ))}
          </div>
          {h && (
            <div className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-lg text-xs pointer-events-none whitespace-nowrap"
              style={{
                left: `${((hover! + 0.5) / days.length) * 100}%`,
                transform: `translate(${hover! < 4 ? "0" : hover! > days.length - 5 ? "-100%" : "-50%"}, -100%)`,
                background: "var(--surface-2)", border: "1px solid var(--border-hover)", color: "var(--text)",
              }}>
              <p className="font-medium">{dayLabel(h.date)}</p>
              {counted(h.date) ? (
                <p style={{ color: "var(--text-2)" }}>{fmt(h.visitors)} visitors · {fmt(h.views)} views</p>
              ) : (
                <p style={{ color: "var(--text-3)" }}>Before visitor counting started</p>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex justify-between text-[10px] mt-2 pl-8" style={{ color: "var(--text-3)" }}>
        <span>{dayLabel(days[0].date)}</span>
        <span>{dayLabel(days[days.length - 1].date)}</span>
      </div>
      {startDay > days[0].date && (
        <p className="text-xs mt-3" style={{ color: "var(--text-3)" }}>
          Visitor counting started {dayLabel(startDay)}; earlier days have no visitor numbers.
        </p>
      )}
      {/* The same numbers as a table, for screen readers */}
      <table className="sr-only">
        <thead><tr><th>Day</th><th>Visitors</th><th>Page views</th></tr></thead>
        <tbody>
          {days.filter(d => counted(d.date)).map(d => (
            <tr key={d.date}><td>{dayLabel(d.date)}</td><td>{d.visitors}</td><td>{d.views}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Table({ title, head, rows, loading, empty }: {
  title: string; head: string[]; rows: string[][]; loading: boolean; empty: string;
}) {
  return (
    <div className="rounded-xl overflow-hidden" style={card}>
      <p className="px-4 pt-4 pb-2 text-xs font-medium" style={{ color: "var(--text-2)" }}>{title}</p>
      {loading ? (
        <div className="p-4 space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-6 rounded animate-pulse" style={{ background: "var(--surface-2)" }} />)}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 pb-5 pt-2 text-xs" style={{ color: "var(--text-3)" }}>{empty}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)" }}>
              {head.map((c, i) => (
                <th key={c} className={`px-4 py-2 font-medium ${i ? "text-right" : "text-left"}`} style={{ color: "var(--text-3)" }}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={r[0]} style={{ borderBottom: ri < rows.length - 1 ? "1px solid var(--border)" : "none" }}>
                {r.map((c, i) => (
                  <td key={i} className={`px-4 py-2.5 font-mono ${i ? "text-right" : "text-left break-all"}`} style={{ color: "var(--text-2)" }}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
