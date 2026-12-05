"use client";

// DineMitra owner home — what the restaurant owner needs at a glance:
// live tables, what's waiting, today's money, and one-tap actions.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight, BellRing, Check, ChefHat, CircleDot, CookingPot, GlassWater, Plus, QrCode, ReceiptText,
  Settings2, Star, UtensilsCrossed, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useInvoices, useSalesAnalytics, useSalesSummary } from "@/hooks/useInvoices";
import { useShopSettings } from "@/hooks/useShopSettings";
import { useMe } from "@/hooks/useAuth";
import { api } from "@/lib/api";

interface ActiveOrder { id: number; pickupCode: string; status: string; total: number; itemCount: number; createdAt: string }
interface TableItem { id: string; name: string; activeOrders: ActiveOrder[] }
interface TablesRes { tables: TableItem[]; totalTables: number; occupiedCount: number }
interface ServiceReq { id: string; table: string; type: "WAITER" | "WATER" | "BILL"; createdAt: number; lastAt: number; count: number }

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const pct = (cur?: number, prev?: number) => (cur == null || prev == null || prev === 0 ? null : Math.round(((cur - prev) / prev) * 100));
const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(t); }, [ms]);
  return now;
}
const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.round((now - t) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

type TState = "free" | "new" | "cooking" | "ready";
const T_STYLE: Record<TState, { label: string; dot: string; chip: string; card: string }> = {
  free: { label: "Free", dot: "bg-zinc-300", chip: "bg-zinc-100 text-zinc-500", card: "border-border bg-surface" },
  new: { label: "New order", dot: "bg-[#E8590C]", chip: "bg-[#E8590C]/10 text-[#B4430A]", card: "border-[#E8590C]/35 bg-[#E8590C]/[0.04]" },
  cooking: { label: "Cooking", dot: "bg-amber-500", chip: "bg-amber-500/10 text-amber-700", card: "border-amber-400/40 bg-amber-50/50" },
  ready: { label: "Ready to serve", dot: "bg-[#0F5132]", chip: "bg-[#0F5132]/10 text-[#0F5132]", card: "border-[#0F5132]/30 bg-[#0F5132]/[0.04]" },
};
const tableState = (t: TableItem): TState => {
  const s = t.activeOrders.map((o) => o.status);
  if (!s.length) return "free";
  if (s.includes("NEW")) return "new";
  if (s.includes("READY")) return "ready";
  return "cooking";
};
const REQ = { WAITER: { label: "Needs waiter", Icon: BellRing }, WATER: { label: "Needs water", Icon: GlassWater }, BILL: { label: "Wants the bill", Icon: ReceiptText } };

export default function OwnerHome() {
  const router = useRouter();
  const qc = useQueryClient();
  const now = useNow();
  const { data: me } = useMe();
  const { data: shop } = useShopSettings();
  const { data: summary } = useSalesSummary();
  const { data: invoices } = useInvoices();
  const { data: analytics } = useSalesAnalytics();
  const { data: tablesRes } = useQuery({ queryKey: ["tables"], queryFn: () => api.get<TablesRes>("/tables"), refetchInterval: 6_000 });
  const { data: reqRes } = useQuery({ queryKey: ["service-requests"], queryFn: () => api.get<{ requests: ServiceReq[] }>("/service/requests"), refetchInterval: 5_000 });

  useEffect(() => { if (me?.role === "franchisor") router.replace("/branches"); }, [me, router]);

  const tables = tablesRes?.tables ?? [];
  const requests = (reqRes?.requests ?? []).slice().sort((a, b) => a.createdAt - b.createdAt);
  const busy = tables.filter((t) => t.activeOrders.length).length;
  const newOrders = tables.reduce((n, t) => n + t.activeOrders.filter((o) => o.status === "NEW").length, 0);
  const runningTotal = tables.reduce((n, t) => n + t.activeOrders.reduce((m, o) => m + o.total, 0), 0);

  const trend = analytics?.trend ?? [];
  const today = trend.at(-1);
  const delta = pct(today?.revenue, trend.at(-2)?.revenue);
  const maxRev = Math.max(1, ...trend.map((t) => t.revenue));

  const split = useMemo(() => {
    const out = { CASH: 0, UPI: 0, CARD: 0 } as Record<"CASH" | "UPI" | "CARD", number>;
    for (const v of invoices ?? []) if (sameDay(v.createdAt) && v.paymentMethod in out) out[v.paymentMethod] += v.totalAmount;
    return out;
  }, [invoices]);
  const splitTotal = split.CASH + split.UPI + split.CARD;

  const done = async (id: string) => {
    qc.setQueryData<{ requests: ServiceReq[] }>(["service-requests"], (d) => (d ? { requests: d.requests.filter((r) => r.id !== id) } : d));
    try { await api.post(`/service/requests/${id}/done`); } finally { qc.invalidateQueries({ queryKey: ["service-requests"] }); }
  };

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstTable = tables[0]?.name ?? "Table 1";
  const missingSetup = shop && (!shop.upiId || !shop.googleReviewUrl);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-foreground-muted">{greet}{me ? `, ${me.name.split(" ")[0]}` : ""}</p>
          <h1 className="mt-0.5 truncate text-[1.6rem] font-semibold leading-tight tracking-[-0.02em]">{shop?.shopName ?? "Your restaurant"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/menu?table=${encodeURIComponent(firstTable)}`} target="_blank" rel="noopener noreferrer">
            <Button variant="secondary" type="button"><ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Guest menu</Button>
          </a>
          <Link href="/orders"><Button type="button"><ChefHat className="h-4 w-4" aria-hidden="true" /> Kitchen Orders</Button></Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="col-span-2 rounded-2xl bg-[#0F5132] p-5 text-white lg:col-span-1">
          <p className="flex items-center gap-2 text-xs font-medium text-white/75"><Wallet className="h-4 w-4" aria-hidden="true" /> Today&apos;s sales</p>
          <p className="mt-2.5 text-[2rem] font-semibold leading-none tracking-tight tabular-nums">{inr(summary?.todaysRevenue ?? 0)}</p>
          <p className="mt-2 text-xs text-white/75">
            {summary?.todaysCount ?? 0} bills{delta != null && <> · {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}% vs yesterday</>}
          </p>
        </div>
        <Kpi label="Tables busy" value={`${busy} / ${tables.length || "–"}`} sub={runningTotal ? `${inr(runningTotal)} running` : "All tables free"} Icon={UtensilsCrossed} />
        <Kpi label="New orders" value={String(newOrders)} sub={newOrders ? "Waiting to start" : "Nothing waiting"} Icon={CookingPot} tone={newOrders ? "alert" : undefined} href="/orders" />
        <div className="col-span-2 lg:col-span-1"><Kpi label="Guest calls" value={String(requests.length)} sub={requests.length ? "Waiter / water / bill" : "No one waiting"} Icon={BellRing} tone={requests.length ? "alert" : undefined} /></div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        {/* Live tables */}
        <section className="card-surface col-span-12 p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[0.95rem] font-semibold tracking-tight">Live tables</h2>
              <p className="text-xs text-foreground-muted">Updates every few seconds</p>
            </div>
            <Link href="/tables" className="text-xs font-semibold text-brand hover:underline">Floor view</Link>
          </div>
          {tables.length === 0 ? (
            <p className="py-10 text-center text-sm text-foreground-muted">No tables yet. Add them in Tables &amp; QR.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {tables.map((t) => {
                const st = tableState(t);
                const S = T_STYLE[st];
                const total = t.activeOrders.reduce((n, o) => n + o.total, 0);
                const since = t.activeOrders.length ? Math.min(...t.activeOrders.map((o) => +new Date(o.createdAt))) : 0;
                return (
                  <Link key={t.id} href={st === "free" ? "/tables" : "/orders"} className={`group rounded-xl border p-3 transition-colors hover:border-zinc-300 ${S.card}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{t.name}</span>
                      <span className={`h-2 w-2 shrink-0 rounded-full ${S.dot} ${st === "new" ? "animate-pulse" : ""}`} aria-hidden="true" />
                    </div>
                    <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${S.chip}`}>{S.label}</span>
                    <div className="mt-2 flex items-baseline justify-between text-xs text-foreground-muted">
                      <span className="font-semibold tabular-nums text-foreground">{total ? inr(total) : "—"}</span>
                      <span>{since ? ago(since, now) : ""}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Guest calls */}
        <section className="card-surface col-span-12 flex flex-col p-5 lg:col-span-4">
          <h2 className="text-[0.95rem] font-semibold tracking-tight">Guest calls</h2>
          <p className="mb-3 text-xs text-foreground-muted">From the Waiter / Water / Bill buttons on the QR menu</p>
          {requests.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted"><Check className="h-5 w-5 text-foreground-muted" /></span>
              <p className="text-sm text-foreground-muted">No one is waiting</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {requests.slice(0, 6).map((r) => {
                const R = REQ[r.type];
                return (
                  <li key={r.id} className="flex items-center gap-3 rounded-xl border border-[#E8590C]/25 bg-[#E8590C]/[0.04] p-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8590C] text-white"><R.Icon className="h-4 w-4" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{r.table} · {R.label}</p>
                      <p className="text-xs text-foreground-muted">{ago(r.createdAt, now)} ago{r.count > 1 ? ` · asked ${r.count}×` : ""}</p>
                    </div>
                    <button type="button" onClick={() => done(r.id)} className="press inline-flex h-8 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 text-xs font-semibold text-white">
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Done
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Revenue trend */}
        <section className="card-surface col-span-12 p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[0.95rem] font-semibold tracking-tight">Sales, last 14 days</h2>
            <Link href="/reports" className="text-xs font-semibold text-brand hover:underline">Reports</Link>
          </div>
          {trend.some((t) => t.revenue > 0) ? (
            <div className="flex h-36 items-end gap-1.5 sm:gap-2" role="img" aria-label={`Daily sales for the last ${trend.length} days; today ${inr(today?.revenue ?? 0)}`}>
              {trend.map((t, i) => (
                <div key={t.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${new Date(t.date).toLocaleDateString("en-IN")} — ${inr(t.revenue)} · ${t.count} bills`}>
                  <div className="bar-grow w-full max-w-[26px] rounded-md" style={{ height: `${Math.max(5, (t.revenue / maxRev) * 100)}%`, background: i === trend.length - 1 ? "#0F5132" : "color-mix(in srgb, #0F5132 18%, #f4f4f5)", "--i": i } as React.CSSProperties} />
                  <span className="text-[10px] text-foreground-muted">{new Date(t.date).toLocaleDateString("en-IN", { weekday: "narrow" })}</span>
                </div>
              ))}
            </div>
          ) : <p className="py-12 text-center text-sm text-foreground-muted">Sales will show here after the first bills.</p>}
        </section>

        {/* Payments + quick actions */}
        <div className="col-span-12 flex flex-col gap-4 lg:col-span-4">
          <section className="card-surface p-5">
            <h2 className="text-[0.95rem] font-semibold tracking-tight">Today&apos;s payments</h2>
            {splitTotal === 0 ? (
              <p className="py-4 text-sm text-foreground-muted">No bills closed yet today.</p>
            ) : (
              <>
                <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-surface-muted">
                  <span style={{ width: `${(split.UPI / splitTotal) * 100}%` }} className="bg-[#0F5132]" />
                  <span style={{ width: `${(split.CASH / splitTotal) * 100}%` }} className="bg-amber-500" />
                  <span style={{ width: `${(split.CARD / splitTotal) * 100}%` }} className="bg-zinc-400" />
                </div>
                <ul className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  {([["UPI", "bg-[#0F5132]"], ["CASH", "bg-amber-500"], ["CARD", "bg-zinc-400"]] as const).map(([k, c]) => (
                    <li key={k}>
                      <span className="flex items-center gap-1.5 text-foreground-muted"><span className={`h-2 w-2 rounded-full ${c}`} />{k === "CASH" ? "Cash" : k === "CARD" ? "Card" : "UPI"}</span>
                      <span className="mt-0.5 block text-sm font-semibold tabular-nums">{inr(split[k])}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="card-surface p-5">
            <h2 className="mb-3 text-[0.95rem] font-semibold tracking-tight">Quick actions</h2>
            <div className="grid grid-cols-2 gap-2">
              <Action href="/inventory" Icon={Plus} label="Add / edit dish" />
              <Action href="/tables" Icon={QrCode} label="Print table QR" />
              <Action href="/sales" Icon={ReceiptText} label="Today's bills" />
              <Action href="/settings?tab=Payments" Icon={Settings2} label="UPI & reviews" />
            </div>
          </section>

          {missingSetup && (
            <Link href="/settings?tab=Payments" className="flex items-start gap-3 rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-sm">
              <Star className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                <span className="block font-semibold text-amber-900">Finish setup</span>
                <span className="text-amber-800">{!shop?.upiId ? "Add your UPI ID so guests can pay from the table. " : ""}{!shop?.googleReviewUrl ? "Add your Google review link to get more reviews." : ""}</span>
              </span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, Icon, tone, href }: { label: string; value: string; sub: string; Icon: React.ElementType; tone?: "alert"; href?: string }) {
  const body = (
    <div className={`h-full rounded-2xl border p-5 transition-colors ${tone === "alert" ? "border-[#E8590C]/35 bg-[#E8590C]/[0.05]" : "card-surface"}`}>
      <p className="flex items-center gap-2 text-xs font-medium text-foreground-muted">
        <Icon className={`h-4 w-4 ${tone === "alert" ? "text-[#E8590C]" : "text-brand"}`} aria-hidden="true" /> {label}
        {tone === "alert" && <CircleDot className="ml-auto h-3.5 w-3.5 animate-pulse text-[#E8590C]" aria-hidden="true" />}
      </p>
      <p className="mt-2.5 text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums">{value}</p>
      <p className="mt-2 truncate text-xs text-foreground-muted">{sub}</p>
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

function Action({ href, Icon, label }: { href: string; Icon: React.ElementType; label: string }) {
  return (
    <Link href={href} className="press flex flex-col gap-2 rounded-xl border border-border bg-surface p-3 text-sm font-medium transition-colors hover:bg-surface-muted">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand"><Icon className="h-4 w-4" aria-hidden="true" /></span>
      {label}
    </Link>
  );
}
