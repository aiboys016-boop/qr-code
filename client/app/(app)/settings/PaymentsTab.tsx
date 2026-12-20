"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ImagePlus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Toggle";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/Toast";
import { usePasswordConfirm } from "@/components/PasswordConfirm";
import { api, describeApiError } from "@/lib/api";
import { useCurrencies } from "@/hooks/useShopSettings";
import type { ShopSettings } from "@/lib/types";
import { useSaver } from "./useSaver";
import { compressImage, productImageSrc } from "@/lib/productImage";

const RESTAURANT_MODE = true;

export function PaymentsTab({ settings }: { settings: ShopSettings }) {
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <MenuLookCard settings={settings} />
      <UpiCard settings={settings} />
      <StampCardSettings settings={settings} />
      {/* DineMitra: card terminals / foreign currency are retail extras — hidden for restaurants. */}
      {!RESTAURANT_MODE && <TerminalCard />}
      {!RESTAURANT_MODE && <FxCard base={settings.currencyCode} />}
    </div>
  );
}

// DineMitra: each restaurant's own cover photo, logo and one-line tagline on the table QR menu.
function MenuLookCard({ settings }: { settings: ShopSettings }) {
  const save = useSaver();
  const { show } = useToast();
  const [cover, setCover] = useState<string | null>(settings.menuCoverImage ?? null);
  const [logo, setLogo] = useState<string | null>(settings.menuLogoImage ?? null);
  const [tagline, setTagline] = useState(settings.menuTagline ?? "");
  const coverRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const src = (v: string | null) => (v ? (v.startsWith("data:") ? v : productImageSrc(v)) : null);
  const pick = (set: (v: string) => void, maxSide: number) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { set(await compressImage(f, maxSide, 0.8)); } catch (err) { show(err instanceof Error ? err.message : "Could not use that image", "error"); }
  };
  const initials = settings.shopName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <Card className="flex flex-col gap-5 p-6">
      <div>
        <h2 className="text-base font-semibold">Table QR menu look</h2>
        <p className="mt-1 text-sm text-foreground-muted">What guests see at the top of the menu after scanning. A real photo of your place or your best dish works best.</p>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Cover photo</span>
        <div className="relative aspect-[16/7] w-full overflow-hidden rounded-xl border border-border bg-surface-muted">
          {src(cover) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src(cover)!} alt="Menu cover" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-foreground-muted">
              <ImagePlus className="h-7 w-7 opacity-40" aria-hidden="true" />
              <span className="text-xs">No cover — the menu shows a clean header with your name</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => coverRef.current?.click()}>{cover ? "Change cover" : "Add cover photo"}</Button>
          {cover && <Button type="button" variant="ghost" onClick={() => setCover(null)}><Trash2 className="h-4 w-4" aria-hidden="true" /> Remove</Button>}
        </div>
        <input ref={coverRef} type="file" accept="image/*" className="sr-only" aria-label="Cover photo file" onChange={pick(setCover, 1400)} />
      </div>

      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-[#0F5132] text-lg font-bold text-white">
          {src(logo) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src(logo)!} alt="Logo" className="h-full w-full bg-white object-contain" />
          ) : initials}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Logo <span className="font-normal text-foreground-muted">(optional — your initials are used if empty)</span></span>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => logoRef.current?.click()}>{logo ? "Change logo" : "Add logo"}</Button>
            {logo && <Button type="button" variant="ghost" onClick={() => setLogo(null)}><Trash2 className="h-4 w-4" aria-hidden="true" /> Remove</Button>}
          </div>
        </div>
        <input ref={logoRef} type="file" accept="image/*" className="sr-only" aria-label="Logo file" onChange={pick(setLogo, 400)} />
      </div>

      <Field label="Tagline (optional)" placeholder="e.g. Pahadi · North Indian · Chinese" maxLength={80} value={tagline} onChange={(e) => setTagline(e.target.value)} />

      <div><Button onClick={() => save({ menuCoverImage: cover, menuLogoImage: logo, menuTagline: tagline.trim() })}>Save menu look</Button></div>
    </Card>
  );
}

function UpiCard({ settings }: { settings: ShopSettings }) {
  const save = useSaver();
  const [upi, setUpi] = useState(settings.upiId ?? "");
  const [review, setReview] = useState(settings.googleReviewUrl ?? "");
  const [insta, setInsta] = useState(settings.instagramHandle ?? "");
  const [drawer, setDrawer] = useState(settings.cashDrawer);
  return (
    <Card className="flex flex-col gap-5 p-6">
      <div>
        <h2 className="text-base font-semibold">Guest payments, reviews &amp; Instagram</h2>
        <p className="mt-1 text-sm text-foreground-muted">These show on the table QR menu after a guest orders.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Field label="Your UPI ID" placeholder="yourshop@okhdfcbank" value={upi} onChange={(e) => setUpi(e.target.value.trim())} />
        <p className="text-xs leading-relaxed text-foreground-muted">
          Guests get a <b>&quot;Pay by UPI&quot;</b> button with the exact bill amount. Money goes straight to this UPI ID — no gateway, no fees.
          Staff checks the payment in the UPI app / sound box before closing the bill. Leave empty to allow only cash / card at the table.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Field label="Google review link" placeholder="https://g.page/r/XXXXXXXX/review" value={review} onChange={(e) => setReview(e.target.value.trim())} />
        <p className="text-xs leading-relaxed text-foreground-muted">
          Get it from Google Business Profile → <b>Ask for reviews</b> → copy link. After the meal every guest sees <b>&quot;Rate us on Google&quot;</b>.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Field label="Instagram handle" placeholder="pahadirasoi.cafe" value={insta} onChange={(e) => setInsta(e.target.value.trim())} />
        <p className="text-xs leading-relaxed text-foreground-muted">
          Just the name after instagram.com/ (a pasted link or @ is fine). Guests get a <b>&quot;Follow us&quot;</b> button after the meal and it is printed on the table stands.
        </p>
      </div>
      <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-relaxed text-foreground-muted">
        Google and Instagram don&apos;t allow rewards for reviews or follows, or asking only happy guests. DineMitra shows the same buttons to every guest and never gives a discount for them — your profile stays safe.
      </p>
      {!RESTAURANT_MODE && <Toggle label="Open the cash drawer on cash sales" description="Sends the standard drawer-kick pulse through the receipt printer's RJ11 port." checked={drawer} onChange={setDrawer} />}
      <div><Button onClick={() => save({ upiId: upi, googleReviewUrl: review, instagramHandle: insta, cashDrawer: drawer })}>Save</Button></div>
    </Card>
  );
}

// DineMitra stamp card: one stamp per visit day, tied to the guest's phone number.
function StampCardSettings({ settings }: { settings: ShopSettings }) {
  const save = useSaver();
  const [on, setOn] = useState(Boolean(settings.stampsEnabled));
  const [needed, setNeeded] = useState(String(settings.stampsNeeded ?? 6));
  const [reward, setReward] = useState(settings.stampReward ?? "");
  return (
    <Card className="flex flex-col gap-5 p-6">
      <div>
        <h2 className="text-base font-semibold">Stamp card</h2>
        <p className="mt-1 text-sm text-foreground-muted">Like a paper chai card, but on the guest&apos;s phone. No card to print, nothing to lose.</p>
      </div>
      <Toggle label="Give stamps" description="One stamp per visit day when the order is served or billed with the guest's mobile number. Two orders on the same day = one stamp." checked={on} onChange={setOn} />
      {on && (
        <>
          <Select label="Stamps for a reward" value={needed} onChange={(e) => setNeeded(e.target.value)}
            options={[4, 5, 6, 8, 10, 12].map((n) => ({ value: String(n), label: `${n} visits` }))} />
          <Field label="Reward" placeholder="e.g. Free dessert, or 1 free chai" maxLength={80} value={reward} onChange={(e) => setReward(e.target.value)} />
          <p className="text-xs leading-relaxed text-foreground-muted">Guests see their stamps on the menu. When a card is full, hand over the reward and tap <b>Reward given</b> in <b>Guest Feedback → Stamp cards</b>.</p>
        </>
      )}
      <div><Button onClick={() => save({ stampsEnabled: on, stampsNeeded: Number(needed), stampReward: reward.trim() })}>Save stamp card</Button></div>
    </Card>
  );
}

function TerminalCard() {
  const { show } = useToast();
  const qc = useQueryClient();
  const { withPasswordConfirm } = usePasswordConfirm();
  const { data } = useQuery({ queryKey: ["terminal-config"], queryFn: () => api.get<{ provider: string; configured: boolean; readerId: string; deviceId: string; sandbox: boolean }>("/payments/terminal-config") });
  const [provider, setProvider] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [readerId, setReaderId] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState<boolean | null>(null);
  const p = provider ?? data?.provider ?? "none";
  const rid = readerId ?? (p === "square" ? data?.deviceId : data?.readerId) ?? "";

  const saveCfg = useMutation({
    mutationFn: () => withPasswordConfirm("save card-terminal settings", (confirmPassword) =>
      api.put("/payments/terminal-config", { provider: p, ...(secret ? { secret } : {}), ...(p === "stripe" ? { readerId: rid } : {}), ...(p === "square" ? { deviceId: rid, sandbox: sandbox ?? data?.sandbox ?? false } : {}), confirmPassword })),
    onSuccess: (r) => { if (r) { show("Saved", "success"); setSecret(""); qc.invalidateQueries({ queryKey: ["terminal-config"] }); qc.invalidateQueries({ queryKey: ["shop-settings"] }); } },
    onError: (e) => show(describeApiError(e, "Could not save"), "error"),
  });

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-base font-semibold">Card terminal</h2>
      <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">Experimental: written against the Stripe Terminal and Square APIs but not yet tested on a live reader from this project. Pilot it with a test key and a real device before relying on it.</p>
      <Select label="Provider" value={p} onChange={(e) => setProvider(e.target.value)} options={[{ value: "none", label: "None (card sales are recorded manually)" }, { value: "stripe", label: "Stripe Terminal" }, { value: "square", label: "Square Terminal" }]} />
      {p !== "none" && (
        <>
          <Field label={p === "stripe" ? "Stripe secret key (sk_…)" : "Square access token"} type="password" autoComplete="off" placeholder={data?.configured ? "•••••••• stored — leave blank to keep" : ""} value={secret} onChange={(e) => setSecret(e.target.value)} />
          <Field label={p === "stripe" ? "Reader id (tmr_…)" : "Device id"} value={rid} onChange={(e) => setReaderId(e.target.value)} />
          {p === "square" && <Toggle label="Sandbox" checked={sandbox ?? data?.sandbox ?? false} onChange={setSandbox} />}
        </>
      )}
      <div><Button onClick={() => saveCfg.mutate()} disabled={saveCfg.isPending}>Save terminal</Button></div>
    </Card>
  );
}

function FxCard({ base }: { base: string }) {
  const { show } = useToast();
  const qc = useQueryClient();
  const { data: currencies } = useCurrencies();
  const { data: fx } = useQuery({ queryKey: ["fx"], queryFn: () => api.get<{ base: string; rates: Record<string, number>; updatedAt: string | null }>("/payments/fx") });
  const [rates, setRates] = useState<Record<string, string> | null>(null);
  const [add, setAdd] = useState("USD");
  const cur = rates ?? Object.fromEntries(Object.entries(fx?.rates ?? {}).map(([k, v]) => [k, String(v)]));

  const saveRates = useMutation({
    mutationFn: () => api.put("/payments/fx", { rates: Object.fromEntries(Object.entries(cur).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) }),
    onSuccess: () => { show("Rates saved", "success"); setRates(null); qc.invalidateQueries({ queryKey: ["fx"] }); },
    onError: (e) => show(describeApiError(e, "Could not save"), "error"),
  });
  const refresh = useMutation({
    mutationFn: () => api.post("/payments/fx/refresh"),
    onSuccess: () => { show("Live rates fetched", "success"); setRates(null); qc.invalidateQueries({ queryKey: ["fx"] }); },
    onError: (e) => show(describeApiError(e, "Could not fetch live rates"), "error"),
  });

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-base font-semibold">Foreign-currency sales</h2>
      <p className="text-sm text-foreground-muted">Let a customer pay in another currency. Enter how many <b>{base}</b> one unit of it is worth (manual works fully offline), or fetch live rates when online.</p>
      <div className="flex flex-col gap-2">
        {Object.entries(cur).map(([code, v]) => (
          <div key={code} className="flex items-center gap-2 text-sm">
            <span className="w-14 font-medium">1 {code} =</span>
            <input aria-label={`Rate for ${code}`} type="number" min={0} step="0.0001" value={v} onChange={(e) => setRates({ ...cur, [code]: e.target.value })} className="tabular w-32 rounded-lg border border-border bg-surface px-2 py-1.5" />
            <span className="text-foreground-muted">{base}</span>
            <Button variant="ghost" onClick={() => { const n = { ...cur }; delete n[code]; setRates(n); }}>Remove</Button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <select aria-label="Currency to add" value={add} onChange={(e) => setAdd(e.target.value)} className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm">
            {Object.keys(currencies ?? {}).filter((c) => c !== base && !(c in cur)).map((c) => <option key={c}>{c}</option>)}
          </select>
          <Button variant="secondary" onClick={() => setRates({ ...cur, [add]: "1" })}>Add currency</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => saveRates.mutate()} disabled={saveRates.isPending}>Save rates</Button>
        <Button variant="secondary" onClick={() => refresh.mutate()} disabled={refresh.isPending}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Fetch live rates</Button>
        {fx?.updatedAt && <span className="text-xs text-foreground-muted">updated {new Date(fx.updatedAt).toLocaleString()}</span>}
      </div>
    </Card>
  );
}
