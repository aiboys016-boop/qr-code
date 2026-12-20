"use client";

// DineMitra: what guests told the owner privately from the table menu, and every guest's stamp card.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, MessageSquareText, Phone, Star } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/Toast";
import { api, describeApiError } from "@/lib/api";

interface Feedback { id: number; rating: number; message: string | null; table: string | null; orderCode: string | null; name: string | null; phone: string | null; seen: boolean; createdAt: string }
interface FeedbackResp { items: Feedback[]; unseen: number; average: number | null; total: number }
interface StampCard { phone: string; name: string | null; lastVisit: string; needed: number; reward: string | null; stamps: number; rewardReady: boolean; rewardsTaken: number; visits: number }
interface StampsResp { settings: { enabled: boolean; needed: number; reward: string | null }; cards: StampCard[] }

const when = (iso: string) => {
  const d = new Date(iso);
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} h ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

function Stars({ n, size = "h-4 w-4" }: { n: number; size?: string }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((k) => <Star key={k} className={`${size} ${k <= n ? "fill-amber-400 text-amber-400" : "text-foreground/20"}`} aria-hidden="true" />)}
    </span>
  );
}

export default function GuestsPage() {
  const [tab, setTab] = useState<"feedback" | "stamps">("feedback");
  const [filter, setFilter] = useState<"all" | "low">("all");
  const qc = useQueryClient();
  const { show } = useToast();
  const fb = useQuery({ queryKey: ["guest-feedback"], queryFn: () => api.get<FeedbackResp>("/guests/feedback"), refetchInterval: 30_000 });
  const st = useQuery({ queryKey: ["guest-stamps"], queryFn: () => api.get<StampsResp>("/guests/stamps"), enabled: tab === "stamps" });

  // opening the page = owner has read the new notes
  // New notes keep a "New" tag while the page is open, even after they're marked read on the server.
  const [newIds, setNewIds] = useState<Set<number>>(() => new Set());
  const markSeen = useMutation({ mutationFn: () => api.post("/guests/feedback/seen", {}), onSuccess: () => qc.invalidateQueries({ queryKey: ["guest-feedback"] }) });
  const unseen = fb.data?.unseen ?? 0;
  useEffect(() => {
    if (unseen > 0 && fb.data) {
      const ids = fb.data.items.filter((f) => !f.seen).map((f) => f.id);
      setNewIds((prev) => new Set([...prev, ...ids]));
      markSeen.mutate();
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [unseen]);

  const redeem = useMutation({
    mutationFn: (phone: string) => api.post("/guests/stamps/redeem", { phone }),
    onSuccess: () => { show("Reward marked as given — card starts again", "success"); qc.invalidateQueries({ queryKey: ["guest-stamps"] }); },
    onError: (e) => show(describeApiError(e), "error"),
  });

  const items = useMemo(() => (fb.data?.items ?? []).filter((f) => filter === "all" || f.rating <= 3), [fb.data, filter]);
  const ready = (st.data?.cards ?? []).filter((c) => c.rewardReady).length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Guest Feedback</h1>
        <p className="text-sm text-foreground/60">Private notes guests send you from the table menu, and their stamp cards.</p>
      </div>

      <div className="flex gap-2" role="tablist">
        <Button role="tab" aria-selected={tab === "feedback"} variant={tab === "feedback" ? "primary" : "secondary"} onClick={() => setTab("feedback")}>
          <MessageSquareText className="h-4 w-4" aria-hidden="true" /> Feedback
        </Button>
        <Button role="tab" aria-selected={tab === "stamps"} variant={tab === "stamps" ? "primary" : "secondary"} onClick={() => setTab("stamps")}>
          <Gift className="h-4 w-4" aria-hidden="true" /> Stamp cards{ready > 0 ? ` (${ready} ready)` : ""}
        </Button>
      </div>

      {tab === "feedback" && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            <Card className="p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground/50">Average</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular-nums">{fb.data?.average ?? "—"} {fb.data?.average != null && <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" />}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground/50">Notes</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{fb.data?.total ?? "—"}</p>
            </Card>
          </div>

          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1 rounded-lg bg-surface-muted p-1 text-sm">
                {(["all", "low"] as const).map((f) => (
                  <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-md px-3 py-1.5 font-medium ${filter === f ? "bg-surface text-foreground shadow-sm" : "text-foreground/60"}`}>
                    {f === "all" ? "All" : "3 stars or less"}
                  </button>
                ))}
              </div>
              <p className="text-xs text-foreground/50">Call back unhappy guests the same day — most come back.</p>
            </div>
            {fb.isLoading ? (
              <p className="py-10 text-center text-sm text-foreground/50">Loading…</p>
            ) : items.length === 0 ? (
              <p className="py-10 text-center text-sm text-foreground/50">{filter === "low" ? "No low ratings. Nice." : "No feedback yet. Guests see a “Tell the owner” button after their food is served."}</p>
            ) : (
              <ul className="divide-y divide-border">
                {items.map((f) => (
                  <li key={f.id} className="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-start sm:gap-4">
                    <div className="flex shrink-0 items-center gap-2 sm:w-40 sm:flex-col sm:items-start sm:gap-1">
                      <Stars n={f.rating} />
                      <span className="text-xs text-foreground/50">{when(f.createdAt)}{newIds.has(f.id) && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">New</span>}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm ${f.message ? "text-foreground" : "italic text-foreground/50"}`}>{f.message || "No message — just the rating."}</p>
                      <p className="mt-1 text-xs text-foreground/55">
                        {[f.name, f.table, f.orderCode ? `Order #${f.orderCode}` : null].filter(Boolean).join(" · ") || "Guest"}
                      </p>
                    </div>
                    {f.phone && (
                      <a href={`tel:+91${f.phone}`} className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-surface-muted">
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {f.phone}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      {tab === "stamps" && (
        <Card className="p-5">
          {st.isLoading ? (
            <p className="py-10 text-center text-sm text-foreground/50">Loading…</p>
          ) : !st.data?.settings.enabled ? (
            <div className="py-10 text-center">
              <p className="text-sm text-foreground/70">The stamp card is off.</p>
              <Link href="/settings?tab=Payments" className="mt-3 inline-block text-sm font-semibold text-brand underline-offset-2 hover:underline">Turn it on in Settings → QR menu &amp; UPI</Link>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-foreground/60">
                {st.data.settings.needed} visits = <b className="text-foreground">{st.data.settings.reward || "reward"}</b>. One stamp per visit day, from served table orders and counter bills with the guest&apos;s mobile number.
              </p>
              {st.data.cards.length === 0 ? (
                <p className="py-10 text-center text-sm text-foreground/50">No stamps yet. Guests who add their mobile number when ordering start collecting.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-max text-left text-sm">
                    <thead>
                      <tr className="text-xs uppercase text-foreground/50">
                        <th className="py-2 pr-4">Guest</th>
                        <th className="py-2 pr-4">Stamps</th>
                        <th className="py-2 pr-4 text-right">Visits</th>
                        <th className="py-2 pr-4 text-right">Rewards given</th>
                        <th className="py-2 pr-4">Last visit</th>
                        <th className="py-2 text-right"><span className="sr-only">Action</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {st.data.cards.map((c) => (
                        <tr key={c.phone} className={c.rewardReady ? "bg-amber-50/60" : undefined}>
                          <td className="py-2.5 pr-4">
                            <p className="font-medium text-foreground">{c.name || "Guest"}</p>
                            <p className="text-xs text-foreground/55">{c.phone}</p>
                          </td>
                          <td className="py-2.5 pr-4">
                            <span className="flex items-center gap-1" aria-label={`${c.stamps} of ${c.needed} stamps`}>
                              {Array.from({ length: c.needed }, (_, i) => (
                                <span key={i} className={`h-3 w-3 rounded-full ${i < c.stamps ? "bg-[#0F5132]" : "border border-foreground/20"}`} />
                              ))}
                              <span className="ml-1.5 text-xs tabular-nums text-foreground/60">{c.stamps}/{c.needed}</span>
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-foreground/70">{c.visits}</td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-foreground/70">{c.rewardsTaken}</td>
                          <td className="py-2.5 pr-4 text-foreground/70">{when(c.lastVisit)}</td>
                          <td className="py-2.5 text-right">
                            {c.rewardReady ? (
                              <Button className="!py-1.5 text-xs" disabled={redeem.isPending} onClick={() => redeem.mutate(c.phone)}>
                                <Gift className="h-3.5 w-3.5" aria-hidden="true" /> Reward given
                              </Button>
                            ) : (
                              <span className="text-xs text-foreground/45">{c.needed - c.stamps} to go</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>
      )}
    </div>
  );
}
