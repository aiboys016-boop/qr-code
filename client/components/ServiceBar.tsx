"use client";

// DineMitra addition: one-tap service requests from the guest's table.
import { useState } from "react";
import { HandPlatter, GlassWater, ReceiptText, Check, Loader2 } from "lucide-react";
import { translate, type Lang, type MsgKey } from "@/lib/menuI18n";

type ReqType = "WAITER" | "WATER" | "BILL";

const BUTTONS: { type: ReqType; label: MsgKey; Icon: typeof HandPlatter; done: MsgKey }[] = [
  { type: "WAITER", label: "callWaiter", Icon: HandPlatter, done: "waiterComing" },
  { type: "WATER", label: "water", Icon: GlassWater, done: "waterComing" },
  { type: "BILL", label: "bill", Icon: ReceiptText, done: "billOnWay" },
];

export function ServiceBar({ table, lang = "en", variant = "cards" }: { table: string; lang?: Lang; variant?: "cards" | "inline" }) {
  const t = (k: MsgKey) => translate(lang, k);
  const [busy, setBusy] = useState<ReqType | null>(null);
  const [sent, setSent] = useState<Partial<Record<ReqType, number>>>({});
  const [toast, setToast] = useState<{ text: string; ok: boolean; id: number } | null>(null);

  function show(text: string, ok = true) {
    const id = Date.now();
    setToast({ text, ok, id });
    window.setTimeout(() => setToast((cur) => (cur && cur.id === id ? null : cur)), 3200);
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
      try { navigator.vibrate?.(12); } catch { /* not supported */ }
      show(data.waitSeconds ? t("alreadySent") : t(b.done));
    } catch {
      show(t("netIssue"), false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label={t("tableService")}>
      <div className={variant === "inline" ? "grid grid-cols-3 divide-x divide-zinc-100" : "grid grid-cols-3 gap-2"}>
        {BUTTONS.map(({ type, label, Icon }) => {
          const recently = sent[type] && Date.now() - (sent[type] as number) < 45_000;
          return (
            <button
              key={type}
              type="button"
              onClick={() => send(type)}
              disabled={busy !== null}
              className={variant === "inline"
                ? `flex h-12 items-center justify-center gap-1.5 whitespace-nowrap px-1 text-[12.5px] font-semibold transition-colors duration-150 first:rounded-bl-2xl last:rounded-br-2xl active:bg-zinc-50 sm:text-[13px] ${recently ? "text-[#0F5132]" : "text-zinc-800"}`
                : `dm-press flex h-[46px] items-center justify-center gap-2 rounded-xl border text-[13px] font-semibold ${recently ? "border-[#0F5132]/25 bg-[#0F5132]/[0.06] text-[#0F5132]" : "border-zinc-200/90 bg-white text-zinc-800"}`}
            >
              {busy === type ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : recently ? (
                <Check className="h-4 w-4" strokeWidth={2.5} />
              ) : (
                <Icon className="h-[17px] w-[17px] text-[#0F5132]" strokeWidth={2} />
              )}
              {t(label)}
            </button>
          );
        })}
      </div>
      {toast && (
        <div key={toast.id} role="status" className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
          <div className={`dm-drop flex items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-lg ${toast.ok ? "bg-zinc-900" : "bg-red-600"}`}>
            {toast.ok && <Check className="h-4 w-4 text-emerald-300" strokeWidth={3} />}
            {toast.text}
          </div>
        </div>
      )}
    </section>
  );
}
