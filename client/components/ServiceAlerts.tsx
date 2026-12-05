"use client";

// DineMitra addition: live staff alerts — new table orders + guest requests
// (call waiter / water / bill), with a chime. Polls every 4 seconds.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, HandPlatter, GlassWater, ReceiptText, Check, X, Volume2, VolumeX } from "lucide-react";
import { api } from "@/lib/api";

type ServiceReq = { id: string; table: string; type: "WAITER" | "WATER" | "BILL"; createdAt: number; lastAt: number; count: number };
type TableOrder = { id: number; pickupCode: string; total: number; itemCount: number; createdAt: string };
type TablesRes = { tables: { name: string; activeOrders: TableOrder[] }[] };
type NewOrder = { key: string; table: string; code: string; total: number; items: number; at: number };

const META = {
  WAITER: { label: "Calling waiter", Icon: HandPlatter },
  WATER: { label: "Needs water", Icon: GlassWater },
  BILL: { label: "Wants the bill", Icon: ReceiptText },
} as const;

function ago(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`;
}

function chime(times = 2) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    for (let r = 0; r < times; r++) {
      [880, 1175].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + r * 0.5 + i * 0.14;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    }
    setTimeout(() => ctx.close().catch(() => {}), 1500);
  } catch {
    /* audio blocked until the first click — fine */
  }
}

export function ServiceAlerts() {
  const [reqs, setReqs] = useState<ServiceReq[]>([]);
  const [orders, setOrders] = useState<NewOrder[]>([]);
  const [sound, setSound] = useState(true);
  const [, tick] = useState(0);
  const seenReq = useRef<Map<string, number>>(new Map());
  const seenOrders = useRef<Set<number> | null>(null);
  const soundRef = useRef(true);
  soundRef.current = sound;

  const poll = useCallback(async () => {
    let ring = false;
    try {
      const { requests } = await api.get<{ requests: ServiceReq[] }>("/service/requests");
      for (const r of requests) {
        const prev = seenReq.current.get(r.id);
        if (prev === undefined || prev < r.lastAt) ring = true;
        seenReq.current.set(r.id, r.lastAt);
      }
      setReqs(requests);
    } catch { /* offline for a moment */ }
    try {
      const data = await api.get<TablesRes>("/tables");
      const all = data.tables.flatMap((t) => t.activeOrders.map((o) => ({ t: t.name, o })));
      if (seenOrders.current === null) {
        seenOrders.current = new Set(all.map((x) => x.o.id)); // first load: no alarm for old orders
      } else {
        const fresh = all.filter((x) => !seenOrders.current!.has(x.o.id));
        if (fresh.length) {
          ring = true;
          fresh.forEach((x) => seenOrders.current!.add(x.o.id));
          setOrders((prev) => [
            ...prev,
            ...fresh.map((x) => ({ key: String(x.o.id), table: x.t, code: x.o.pickupCode, total: x.o.total, items: x.o.itemCount, at: Date.now() })),
          ]);
        }
      }
    } catch { /* ignore */ }
    if (ring && soundRef.current) chime();
  }, []);

  useEffect(() => {
    poll();
    const a = window.setInterval(poll, 4000);
    const b = window.setInterval(() => tick((n) => n + 1), 10000);
    return () => { window.clearInterval(a); window.clearInterval(b); };
  }, [poll]);

  async function done(id: string) {
    setReqs((r) => r.filter((x) => x.id !== id));
    try { await api.post(`/service/requests/${id}/done`); } catch { poll(); }
  }

  if (reqs.length === 0 && orders.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-20 right-3 z-50 flex w-[min(360px,calc(100vw-1.5rem))] flex-col gap-2 sm:bottom-6 sm:right-6" aria-live="polite">
      <div className="pointer-events-auto flex justify-end">
        <button
          type="button"
          onClick={() => setSound((s) => !s)}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-foreground-muted shadow-sm"
          title={sound ? "Mute alerts" : "Unmute alerts"}
        >
          {sound ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />} {sound ? "Sound on" : "Muted"}
        </button>
      </div>
      {orders.map((o) => (
        <div key={o.key} className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-emerald-600/30 bg-surface p-3 shadow-lg">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white">
            <BellRing className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">New order · {o.table}</p>
            <p className="text-xs text-foreground-muted">#{o.code} · {o.items} items · ₹{o.total.toLocaleString("en-IN")} · {ago(o.at)}</p>
          </div>
          <Link href="/orders" onClick={() => setOrders((p) => p.filter((x) => x.key !== o.key))} className="rounded-lg bg-brand px-2.5 py-1.5 text-xs font-semibold text-white">
            Open
          </Link>
          <button type="button" aria-label="Dismiss" onClick={() => setOrders((p) => p.filter((x) => x.key !== o.key))} className="text-foreground-muted hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {reqs.map((r) => {
        const { label, Icon } = META[r.type];
        return (
          <div key={r.id} className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-orange-500/40 bg-orange-50 p-3 shadow-lg dark:bg-orange-950/40">
            <span className="flex h-10 w-10 shrink-0 animate-pulse items-center justify-center rounded-full bg-[#E8590C] text-white">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{r.table} · {label}</p>
              <p className="text-xs text-foreground-muted">{ago(r.createdAt)}{r.count > 1 ? ` · asked ${r.count}×` : ""}</p>
            </div>
            <button type="button" onClick={() => done(r.id)} className="inline-flex items-center gap-1 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background">
              <Check className="h-3.5 w-3.5" /> Done
            </button>
          </div>
        );
      })}
    </div>
  );
}
