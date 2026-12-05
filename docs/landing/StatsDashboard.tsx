"use client";
/**
 * The stats page's dashboard (/klive-live-stats/, plan §4): reads the counts from the GoatCounter
 * API in the browser and shows them for one period at a time (All, Today, This week, This month),
 * as a summary row and one bar chart per group of counters.
 *
 * - Two requests (the API allows 4 a second): every path's count since the site started counting
 *   (All), and the daily counts since the earlier of this week's Monday and this month's 1st, summed
 *   into Today, This week and This month. GoatCounter's days follow the timezone in the account's
 *   preferences; the page takes "today" from the viewer's clock, which is the same zone for the
 *   author.
 * - The token reads statistics only. It comes from the build (`NEXT_PUBLIC_GOATCOUNTER_STATS_TOKEN`,
 *   production only), so it is visible in this page's code; the author accepts that (plan §4).
 * - Errors never reach the screen (plan §3): a count that could not be read shows "–", and the
 *   reason goes to console.log.
 */
import { useCallback, useEffect, useState } from "react";

export type StatItem = { label: string; path: string };
export type StatGroup = { title: string; chartTitle?: string; sorted?: boolean; items: StatItem[] };

type Period = "all" | "today" | "week" | "month";
type Counts = Record<Period, number>;

const PERIODS: [Period, string][] = [
  ["all", "All"],
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"]
];

/** Before the site counted anything: "All" starts here */
const COUNTING_SINCE = "2026-12-01T00:00:00Z";

const CODE = /^[a-z0-9-]+$/.test(process.env.NEXT_PUBLIC_GOATCOUNTER_CODE ?? "")
  ? process.env.NEXT_PUBLIC_GOATCOUNTER_CODE
  : "";
const TOKEN = process.env.NEXT_PUBLIC_GOATCOUNTER_STATS_TOKEN ?? "";

const PERIOD_KEY = "klive-live-stats.period";

type HitList = { path: string; count: number; stats?: { day: string; daily: number }[] };

/** A date as GoatCounter writes its days: YYYY-MM-DD, in the viewer's zone */
function dayString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The first days of this week (Monday), this month and today */
function periodStarts(now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const week = new Date(today);
  week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const month = new Date(today.getFullYear(), today.getMonth(), 1);
  return { today, week, month };
}

/** Paths as the dashboard keys them: a page path always ends in "/", an event name is as it is */
function key(path: string): string {
  return path.startsWith("/") && !path.endsWith("/") ? `${path}/` : path;
}

async function fetchHits(query: string): Promise<HitList[]> {
  const response = await fetch(`https://${CODE}.goatcounter.com/api/v0/stats/hits?${query}`, {
    headers: { Authorization: `Bearer ${TOKEN}` }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = (await response.json()) as { hits?: HitList[]; more?: boolean };
  if (!Array.isArray(body.hits)) throw new Error("unexpected answer (no hits)");
  if (body.more) console.log("GoatCounter: more than 100 paths; the stats page shows the first 100");
  return body.hits;
}

/** Every path's counts in the four periods; throws when GoatCounter cannot be read */
async function loadCounts(): Promise<Map<string, Counts>> {
  if (!CODE || !TOKEN) throw new Error("this build has no GoatCounter code or stats token");
  const now = new Date();
  const starts = periodStarts(now);
  const from = new Date(Math.min(starts.week.getTime(), starts.month.getTime()));
  // --- A day early: GoatCounter's day boundaries are in its own zone, the days are matched below
  from.setDate(from.getDate() - 1);
  const [all, recent] = await Promise.all([
    fetchHits(new URLSearchParams({ start: COUNTING_SINCE, limit: "100" }).toString()),
    fetchHits(new URLSearchParams({ start: from.toISOString(), group: "day", limit: "100" }).toString())
  ]);

  const today = dayString(starts.today);
  const week = dayString(starts.week);
  const month = dayString(starts.month);
  const counts = new Map<string, Counts>();
  const entry = (path: string) => {
    const k = key(path);
    let c = counts.get(k);
    if (!c) counts.set(k, (c = { all: 0, today: 0, week: 0, month: 0 }));
    return c;
  };
  for (const hit of all) entry(hit.path).all += hit.count ?? 0;
  for (const hit of recent) {
    const c = entry(hit.path);
    for (const s of hit.stats ?? []) {
      if (s.day > today) continue;
      if (s.day === today) c.today += s.daily;
      if (s.day >= week) c.week += s.daily;
      if (s.day >= month) c.month += s.daily;
    }
  }
  return counts;
}

function readPeriod(): Period {
  try {
    const p = localStorage.getItem(PERIOD_KEY);
    if (p === "all" || p === "today" || p === "week" || p === "month") return p;
  } catch {
    // --- No storage: the default period
  }
  return "all";
}

const number = new Intl.NumberFormat("en");

function show(value: number | undefined): string {
  return value === undefined ? "–" : number.format(value);
}

export default function StatsDashboard({ groups }: Readonly<{ groups: StatGroup[] }>) {
  const [period, setPeriod] = useState<Period>("all");
  const [counts, setCounts] = useState<Map<string, Counts> | null>(null);
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setCounts(await loadCounts());
      setUpdated(new Date());
    } catch (err) {
      console.log("GoatCounter: could not read the statistics:", err instanceof Error ? err.message : err);
      setCounts(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPeriod(readPeriod());
    void refresh();
  }, [refresh]);

  const choose = (p: Period) => {
    setPeriod(p);
    try {
      localStorage.setItem(PERIOD_KEY, p);
    } catch {
      // --- Not remembered; still shown
    }
  };

  /** A counter's value in a period; undefined while it could not be read */
  const value = (path: string, p: Period): number | undefined => (counts ? (counts.get(key(path))?.[p] ?? 0) : undefined);
  const total = (group: StatGroup, p: Period): number | undefined =>
    counts ? group.items.reduce((n, item) => n + (value(item.path, p) ?? 0), 0) : undefined;

  return (
    <>
      <header className="st-head">
        <div>
          <h1>Klive live stats</h1>
          <p className="st-note">
            GoatCounter counts each visitor once per page or link in 8 hours. Days follow the timezone in your
            GoatCounter preferences.
          </p>
        </div>
        <div className="st-refresh">
          <button type="button" className="lp-button" onClick={() => void refresh()} disabled={loading}>
            Refresh
          </button>
          <span className="st-note" aria-live="polite">
            {loading ? "Loading…" : updated ? `Updated ${updated.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}
          </span>
        </div>
      </header>

      <div className="st-periods" role="group" aria-label="Period">
        {PERIODS.map(([p, label]) => (
          <button key={p} type="button" aria-pressed={period === p} onClick={() => choose(p)}>
            {label}
          </button>
        ))}
      </div>

      <section className="st-tiles" aria-label="Summary">
        {groups.map((group) => (
          <div key={group.title} className="st-tile">
            <span className="st-tile-title">{group.title}</span>
            <b>{show(total(group, period))}</b>
            <dl>
              {PERIODS.filter(([p]) => p !== period).map(([p, label]) => (
                <div key={p}>
                  <dt>{label}</dt>
                  <dd>{show(total(group, p))}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>

      <div className="st-charts">
        {groups
          .filter((group) => group.items.length > 1)
          .map((group) => {
            const rows = group.items.map((item) => ({ ...item, n: value(item.path, period) }));
            if (group.sorted) rows.sort((a, b) => (b.n ?? 0) - (a.n ?? 0) || a.label.localeCompare(b.label));
            const max = Math.max(1, ...rows.map((r) => r.n ?? 0));
            return (
              <section key={group.title} className="st-chart" aria-label={`${group.title}: ${group.chartTitle ?? ""}`}>
                <h2>
                  {group.title}
                  {group.chartTitle && <span> · {group.chartTitle}</span>}
                </h2>
                <table>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.path} title={`${row.label}: ${show(row.n)}`}>
                        <th scope="row">{row.label}</th>
                        <td>
                          <span className="st-bar-track">
                            {row.n !== undefined && row.n > 0 && (
                              <span className="st-bar" style={{ width: `${(row.n / max) * 100}%` }} />
                            )}
                          </span>
                        </td>
                        <td className="st-num">{show(row.n)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}
      </div>
    </>
  );
}
