"use client";

// DineMitra addition: one-tap service requests from the guest's table.
import { useState } from "react";
import { HandPlatter, GlassWater, ReceiptText, Check, Loader2 } from "lucide-react";

type ReqType = "WAITER" | "WATER" | "BILL";

const BUTTONS: { type: ReqType; label: string; hi: string; Icon: typeof HandPlatter; done: string }[] = [
  { type: "WAITER", label: "Waiter", hi: "वेटर बुलाएँ", Icon: HandPlatter, done: "Waiter is coming" },
  { type: "WATER", label: "Water", hi: "पानी", Icon: GlassWater, done: "Water is on the way" },
  { type: "BILL", label: "Bill", hi: "बिल लाएँ", Icon: ReceiptText, done: "Bill is on the way" },
];

export function ServiceBar({ table }: { table: string }) {
  const [busy, setBusy] = useState<ReqType | null>(null);
  const [sent, setSent] = useState<Partial<Record<ReqType, number>>>({});
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  function show(text: string, ok = true) {
    setToast({ text, ok });
    window.setTimeout(() => setToast(null), 3200);
  }

  async function send(type: ReqType) {
    if (busy) return;
    setBusy(type);
    try {
      const res = await fetch("/api/service/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table, type }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send");
      setSent((s) => ({ ...s, [type]: Date.now() }));
      const b = BUTTONS.find((x) => x.type === type)!;
      show(data.waitSeconds ? "Already sent — staff has been notified" : b.done);
    } catch {
      show("Network issue — please try again", false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Table service">
      <div className="grid grid-cols-3 divide-x divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200">
        {BUTTONS.map(({ type, label, Icon }) => {
          const recently = sent[type] && Date.now() - (sent[type] as number) < 45_000;
          return (
            <button
              key={type}
              type="button"
              onClick={() => send(type)}
              disabled={busy !== null}
              className={`flex h-12 items-center justify-center gap-2 text-[13px] font-semibold transition active:bg-zinc-100 ${recently ? "bg-[#0F5132]/[0.06] text-[#0F5132]" : "bg-white text-zinc-800"}`}
            >
              {busy === type ? <Loader2 className="h-4 w-4 animate-spin" /> : recently ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Icon className="h-4 w-4 text-zinc-500" />}
              {label}
            </button>
          );
        })}
      </div>
      {toast && (
        <div role="status" className={`fixed left-1/2 top-4 z-[60] -translate-x-1/2 whitespace-nowrap rounded-xl px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-lg ${toast.ok ? "bg-zinc-900" : "bg-red-600"}`}>
          {toast.text}
        </div>
      )}
    </section>
  );
}
