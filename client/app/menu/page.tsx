"use client";

// DineMitra guest menu — opened by scanning the table QR.
// One-hand mobile layout: cover → table service → most ordered → menu → cart → details → live order status.
// English / Hindi switch, veg-only filter. Motion is transform/opacity only and respects reduced-motion.
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { display } from "@/lib/fonts";
import QRCode from "qrcode";
import { Search, X, Minus, Plus, ChevronRight, Check, Clock, ChefHat, BellRing, ArrowLeft, Loader2, Phone, Star, Banknote, Smartphone, MapPin, Flame, ShoppingBag, Navigation, MessageSquareText, Gift } from "lucide-react";
import { ServiceBar } from "@/components/ServiceBar";
import { translate, catLabel, type Lang, type MsgKey } from "@/lib/menuI18n";

// ---------- helpers ----------
const safeLS = {
  get: (k: string): string | null => { try { return window.localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* storage blocked */ } },
  del: (k: string) => { try { window.localStorage.removeItem(k); } catch { /* storage blocked */ } },
};
const money = (n: number) =>
  "₹" + (Math.abs(n % 1) < 0.005
    ? n.toLocaleString("en-IN", { maximumFractionDigits: 0 })
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const NON_VEG = /\b(chicken|mutton|egg|eggs|fish|prawns?|keema|meat|lamb|non[- ]?veg|kebab)\b/i;
const isVeg = (name: string) => !NON_VEG.test(name);
const slug = (s: string) => "cat-" + s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const buzz = () => { try { navigator.vibrate?.(8); } catch { /* not supported */ } };

interface MenuItem {
  id: number;
  name: string;
  category: string;
  originalPrice: number;
  price: number;
  discount: { type: string; value: number } | null;
  unit: string;
  available: boolean;
  image: string | null;
  description?: string | null;
}
interface ShopInfo {
  shopName: string; phone?: string | null; address1?: string | null; upiId?: string | null; googleReviewUrl?: string | null;
  coverImage?: string | null; logoImage?: string | null; tagline?: string | null;
  instagram?: string | null; stamps?: { needed: number; reward: string | null } | null;
}
interface StampCard { stamps: number; needed: number; rewardReady: boolean }
interface MenuPayload { shop?: ShopInfo; items?: MenuItem[]; popular?: unknown[]; demo?: boolean }
const MENU_CACHE_KEY = "dm_menu_cache_v1";
interface PlacedOrder {
  id: number; pickupCode: string; table: string; customerName: string;
  status: string; total: number; paid: boolean; paymentMethod: string; createdAt: string;
  lines?: { name: string; quantity: number; price: number }[];
}
type Sheet = null | "cart" | "details" | "status" | "feedback";

const STATUS_STEPS: { key: string; label: MsgKey; hint: MsgKey; Icon: typeof Check }[] = [
  { key: "NEW", label: "s0", hint: "s0h", Icon: Check },
  { key: "PACKING", label: "s1", hint: "s1h", Icon: ChefHat },
  { key: "READY", label: "s2", hint: "s2h", Icon: BellRing },
];
const statusIndex = (s: string) => (s === "COLLECTED" ? 3 : Math.max(0, STATUS_STEPS.findIndex((x) => x.key === s)));

// ---------- small UI pieces ----------
function InstaGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Stamp card dots — filled = visits so far. The newest stamp pops in once.
function StampDots({ have, need, fresh }: { have: number; need: number; fresh?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
      {Array.from({ length: need }, (_, i) => {
        const on = i < have;
        const last = i === need - 1;
        return (
          <span key={i} className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${on ? "bg-[#0F5132] text-[#F3E3BF]" : last ? "border border-dashed border-[#C9A55C] text-[#85622A]" : "border border-[#DCCFB6] text-transparent"} ${on && fresh && i === have - 1 ? "dm-pop" : ""}`}>
            {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : last ? <Gift className="h-3.5 w-3.5" /> : null}
          </span>
        );
      })}
    </span>
  );
}

function FoodMark({ veg, size = 14 }: { veg: boolean; size?: number }) {
  const c = veg ? "#1B7F3B" : "#8B2E16";
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={veg ? "Vegetarian" : "Non-vegetarian"} className="inline-block shrink-0 align-[-2px]">
      <rect x="0.75" y="0.75" width="12.5" height="12.5" rx="2" fill="#fff" stroke={c} strokeWidth="1.5" />
      {veg ? <circle cx="7" cy="7" r="3.1" fill={c} /> : <path d="M7 3.6 L10.4 9.8 H3.6 Z" fill={c} />}
    </svg>
  );
}

function Stepper({ qty, onAdd, onRemove, size = "md", t }: { qty: number; onAdd: () => void; onRemove: () => void; size?: "md" | "sm"; t: (k: MsgKey) => string }) {
  const h = size === "sm" ? "h-8" : "h-9";
  const w = size === "sm" ? "w-[84px]" : "w-[92px]";
  if (qty === 0) {
    return (
      <button
        type="button"
        onClick={onAdd}
        className={`dm-press ${h} ${w} inline-flex items-center justify-center gap-1 rounded-full border border-[#0F5132]/30 bg-white text-[13px] font-semibold text-[#0F5132] hover:bg-[#0F5132]/[0.05]`}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
        {t("add")}
      </button>
    );
  }
  return (
    <div className={`dm-rise ${h} ${w} flex items-center justify-between rounded-full bg-[#0F5132] text-white shadow-[0_4px_12px_-4px_rgba(15,81,50,0.55)]`}>
      <button type="button" aria-label={t("removeOne")} onClick={onRemove} className="dm-press flex h-full w-8 items-center justify-center rounded-full">
        <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>
      <span key={qty} className="dm-pop text-[13px] font-bold tabular-nums">{qty}</span>
      <button type="button" aria-label={t("addOne")} onClick={onAdd} className="dm-press flex h-full w-8 items-center justify-center rounded-full">
        <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>
    </div>
  );
}

// Fades a photo in once decoded (also handles images already in cache).
function DishImg({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority="low" // the cover photo (fetchPriority high) is what the guest sees first
      decoding="async"
      ref={(el) => { if (el && el.complete && el.naturalWidth) el.dataset.loaded = "1"; }}
      onLoad={(e) => { e.currentTarget.dataset.loaded = "1"; }}
      className={`dm-img ${className ?? ""}`}
    />
  );
}

function BottomSheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), 280);
    return () => window.clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open, onClose]);
  if (!mounted) return null;
  const state = shown && open ? "open" : "closed";
  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center sm:items-center ${open ? "" : "pointer-events-none"}`} role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} data-state={state} className="dm-backdrop absolute inset-0 bg-zinc-950/45" />
      <div data-state={state} className="dm-sheet relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-[22px] bg-white shadow-2xl sm:rounded-[22px]">
        <span aria-hidden="true" className="absolute left-1/2 top-2 z-10 h-1 w-9 -translate-x-1/2 rounded-full bg-zinc-300/90 sm:hidden" />
        {children}
      </div>
    </div>
  );
}

// Three-part progress line used on the order banner and status sheet.
function ProgressLine({ step, served }: { step: number; served: boolean }) {
  return (
    <div className="flex gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => {
        const filled = served || step > i ? 1 : step === i ? 0.55 : 0;
        return (
          <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-200">
            <span className="dm-bar block h-full rounded-full bg-[#0F5132]" style={{ transform: `scaleX(${filled})` }} />
          </span>
        );
      })}
    </div>
  );
}

function useNow(active: boolean, every = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(t);
  }, [active, every]);
  return now;
}

// Opening animation after a QR scan: the restaurant's own photo, logo and name, then the curtain lifts onto the menu.
// Transform/opacity only (GPU), never blocks the menu: it waits for real data, holds briefly, and can be tapped away.
function Splash({ state, shop, table, brand, initials, t, onSkip }: {
  state: "on" | "leaving"; shop: ShopInfo; table: string; brand: boolean; initials: string;
  t: (k: MsgKey, vars?: Record<string, string | number>) => string; onSkip: () => void;
}) {
  const on = brand ? "1" : "0";
  const words = (shop.shopName || "").split(/\s+/).filter(Boolean);
  const d = (ms: number) => ({ transitionDelay: brand ? `${ms}ms` : "0ms" });
  return (
    <div role="status" aria-live="polite" aria-label={brand ? shop.shopName : t("openingMenu")} onClick={onSkip} data-state={state} className="dm-splash fixed inset-0 z-[80] overflow-hidden bg-[#0F5132] text-white">
      <div className="dm-splash-inner absolute inset-0">
        {shop.coverImage && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shop.coverImage} alt="" data-loaded={on} className="dm-splash-photo absolute inset-0 h-full w-full object-cover" />
            <div aria-hidden="true" className="dm-splash-shade absolute inset-0" />
          </>
        )}
        <div className="dm-splash-content relative flex h-full flex-col items-center justify-start px-8 pt-[max(6rem,calc(50svh-150px))] text-center">
          <div className="relative h-[88px] w-[88px]">
            <span aria-hidden="true" data-in={on} className="dm-splash-ghost absolute inset-0 rounded-[26px] bg-white/10 ring-1 ring-white/15" />
            <div data-in={on} className="dm-splash-logo absolute inset-0 flex items-center justify-center overflow-hidden rounded-[26px] bg-white text-[28px] font-bold tracking-tight text-[#0F5132] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.75)]">
              {shop.logoImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shop.logoImage} alt="" className="h-full w-full object-contain" />
              ) : initials}
            </div>
          </div>
          <p className="dm-display mt-6 max-w-[15ch] text-[34px] leading-[1.08] sm:max-w-[22ch] sm:text-[44px]">
            {words.length ? words.map((w, i) => (
              <React.Fragment key={i}>
                {i > 0 && " "}
                <span className="dm-splash-word inline-block overflow-hidden pb-[0.1em] align-bottom">
                  <span data-in={on} className="inline-block" style={d(140 + i * 70)}>{w}</span>
                </span>
              </React.Fragment>
            )) : "\u00a0"}
          </p>
          <span aria-hidden="true" data-in={on} className="dm-splash-rule mt-4 block h-px w-12 bg-[#D8B86F]" style={d(360)} />
          {shop.tagline && (
            <p data-in={on} className="dm-splash-line mt-3 max-w-[32ch] text-[14.5px] leading-snug text-white/80" style={d(430)}>{shop.tagline}</p>
          )}
          <p data-in={on} className="dm-splash-line mt-6 inline-flex h-8 items-center gap-2 rounded-full bg-white/10 px-3.5 text-[13px] font-semibold ring-1 ring-white/15 backdrop-blur-sm" style={d(540)}>
            <span className="h-1.5 w-1.5 rounded-full bg-[#7EE2A8]" aria-hidden="true" />
            {t("welcomeTable", { table })}
          </p>
        </div>
        <div className="dm-splash-content absolute inset-x-0 bottom-[max(2.25rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-3">
          <div data-in={on} className="dm-splash-loader flex flex-col items-center gap-3" aria-hidden={brand}>
            <span className="text-[12.5px] font-medium text-white/65">{t("openingMenu")}</span>
            <span className="h-[3px] w-28 overflow-hidden rounded-full bg-white/15"><span className="dm-splash-bar" /></span>
          </div>
          <span className="text-[11px] font-medium tracking-[0.06em] text-white/45">Powered by DineMitra</span>
        </div>
      </div>
    </div>
  );
}

// ---------- page ----------
function MenuContent() {
  const params = useSearchParams();
  const table = params.get("table") || params.get("t") || "Table 1";

  const [lang, setLang] = useState<Lang>("en");
  const t = useCallback((k: MsgKey, vars?: Record<string, string | number>) => translate(lang, k, vars), [lang]);
  const cat = useCallback((c: string) => catLabel(lang, c), [lang]);

  const [shop, setShop] = useState<ShopInfo>({ shopName: "" });
  const [items, setItems] = useState<MenuItem[]>([]);
  const [popularIds, setPopularIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [activeCat, setActiveCat] = useState<string>("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [lastAdded, setLastAdded] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [demoFor, setDemoFor] = useState("");
  const [isDemo, setIsDemo] = useState(false);
  const [upiDemoNote, setUpiDemoNote] = useState(false);
  const [preview, setPreview] = useState<MenuItem | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const openPreview = (item: MenuItem) => { setPreview(item); setPreviewOpen(true); };
  const closePreview = useCallback(() => setPreviewOpen(false), []);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [payMode, setPayMode] = useState<"CASH" | "UPI">("CASH");
  const [placing, setPlacing] = useState(false);
  const [formError, setFormError] = useState("");

  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [upiQr, setUpiQr] = useState("");
  // stamp card + private feedback
  const [stampCard, setStampCard] = useState<StampCard | null>(null);
  const [fbRating, setFbRating] = useState(0);
  const [fbText, setFbText] = useState("");
  const [fbState, setFbState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const tabsRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const coverRef = useRef<HTMLImageElement>(null);
  const clickScrolling = useRef(false);

  // language + veg preference
  useEffect(() => {
    const l = safeLS.get("dm_lang");
    if (l === "hi" || l === "en") setLang(l);
    if (safeLS.get("dm_veg") === "1") setVegOnly(true);
  }, []);
  useEffect(() => { document.documentElement.lang = lang === "hi" ? "hi" : "en"; }, [lang]);
  const switchLang = (l: Lang) => { setLang(l); safeLS.set("dm_lang", l); };
  const toggleVeg = () => setVegOnly((v) => { safeLS.set("dm_veg", v ? "0" : "1"); return !v; });

  // load menu
  // Repeat scans open instantly from the last copy on this phone, then refresh from the server.
  const load = useCallback(async () => {
    setLoadError(false);
    let cached: MenuPayload | null = null;
    try { const raw = safeLS.get(MENU_CACHE_KEY); if (raw) cached = JSON.parse(raw); } catch { cached = null; }
    if (!cached || !Array.isArray(cached.items)) cached = null;
    const apply = async (data: MenuPayload) => {
      const s: ShopInfo = { ...(data.shop || { shopName: "Menu" }) };
      // Sales demo personalisation (only when the server runs in demo mode):
      // ?for=<restaurant name>&pid=<Google Place ID>&area=<locality>
      if (data.demo) {
        setIsDemo(true);
        const q = new URLSearchParams(window.location.search);
        let forName = (q.get("for") || "").trim().slice(0, 60);
        let pid = (q.get("pid") || "").trim();
        let area = (q.get("area") || "").trim().slice(0, 60);
        // short form for QR codes: ?d=<slug> looked up in /demo-leads.json
        const slugQ = (q.get("d") || "").trim().toLowerCase();
        if (slugQ && /^[a-z0-9_-]{2,40}$/.test(slugQ)) {
          try {
            const leads = await fetch("/demo-leads.json", { cache: "no-store" }).then((r) => r.json());
            const L = leads?.[slugQ];
            if (L) {
              forName = String(L.for || "").slice(0, 60);
              pid = String(L.pid || "");
              area = String(L.area || "").slice(0, 60);
            }
          } catch {}
        }
        if (forName) {
          s.shopName = forName;
          s.address1 = area || "Haldwani";
          s.phone = null;
          s.tagline = null;
          s.logoImage = null;
          s.instagram = null; // we don't know their handle — never show a wrong one
          const handle = forName.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16) || "restaurant";
          if (s.upiId) s.upiId = `${handle}@okdemo`;
          setDemoFor(forName);
        }
        if (/^[A-Za-z0-9_-]{10,200}$/.test(pid)) s.googleReviewUrl = `https://search.google.com/local/writereview?placeid=${pid}`;
      }
      setShop(s);
      setItems(data.items || []);
      setPopularIds(Array.isArray(data.popular) ? data.popular.filter((n: unknown): n is number => typeof n === "number") : []);
    };
    if (cached) {
      try { await apply(cached); setLoading(false); } catch { cached = null; }
    }
    if (!cached) setLoading(true);
    try {
      const res = await fetch("/api/public/menu");
      if (!res.ok) throw new Error();
      const data: MenuPayload = await res.json();
      await apply(data);
      safeLS.set(MENU_CACHE_KEY, JSON.stringify(data));
    } catch {
      if (!cached) setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // restore guest details + running order
  useEffect(() => {
    setName(safeLS.get("dm_guest_name") || "");
    setPhone(safeLS.get("dm_guest_phone") || "");
    try {
      const saved = safeLS.get("dm_active_order");
      if (saved) {
        const o = JSON.parse(saved) as PlacedOrder;
        // only restore same-table orders from the last 6 hours
        if (o.table === table && Date.now() - new Date(o.createdAt).getTime() < 6 * 3600_000) setOrder(o);
      }
    } catch { /* ignore */ }
  }, [table]);

  // live order status — every 5 s while the page is on screen; paused when the phone is locked or
  // the guest switches app (most guests do while waiting), and checked again the moment they return.
  // Stops for good once the order is served or cancelled.
  useEffect(() => {
    if (!order?.pickupCode || order.status === "COLLECTED" || order.status === "CANCELLED") return;
    const code = order.pickupCode;
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch(`/api/public/order/${code}`);
        if (res.status === 404) { safeLS.del("dm_active_order"); setOrder(null); return; } // order no longer exists
        if (!res.ok) return;
        const { order: o } = await res.json();
        if (o) setOrder((prev) => {
          if (!prev || prev.pickupCode !== code) return prev;
          const next = { ...prev, status: o.status, paid: o.paid };
          safeLS.set("dm_active_order", JSON.stringify(next));
          return next;
        });
      } catch { /* offline for a moment */ } finally { busy = false; }
    };
    const iv = window.setInterval(poll, 5000);
    const onVis = () => { if (!document.hidden) poll(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(iv); document.removeEventListener("visibilitychange", onVis); };
  }, [order?.pickupCode, order?.status]);
  const clearOrder = () => { safeLS.del("dm_active_order"); setOrder(null); setSheet(null); };

  // gentle parallax on the cover photo
  useEffect(() => {
    if (loading) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Modern browsers run the parallax in CSS (scroll-driven animation on the compositor) — no JS per frame.
    if (typeof CSS !== "undefined" && CSS.supports("animation-timeline: scroll()")) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = Math.min(window.scrollY, 320);
        if (coverRef.current) coverRef.current.style.transform = `translate3d(0, ${y * 0.3}px, 0)`;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, [loading]);

  const visibleItems = useMemo(() => (vegOnly ? items.filter((i) => isVeg(i.name)) : items), [items, vegOnly]);

  // categories in menu order
  const categories = useMemo(() => {
    const seen: string[] = [];
    visibleItems.forEach((i) => { if (!seen.includes(i.category)) seen.push(i.category); });
    return seen;
  }, [visibleItems]);
  useEffect(() => { if (categories.length && !categories.includes(activeCat)) setActiveCat(categories[0]); }, [categories, activeCat]);

  const grouped = useMemo(() => categories.map((c) => ({ cat: c, list: visibleItems.filter((i) => i.category === c) })), [categories, visibleItems]);
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return visibleItems.filter((i) => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || cat(i.category).includes(query.trim()));
  }, [visibleItems, query, cat]);

  const popular = useMemo(() => {
    const byId = new Map(visibleItems.map((i) => [i.id, i]));
    return popularIds.map((id) => byId.get(id)).filter((i): i is MenuItem => Boolean(i && i.available && i.image)).slice(0, 8);
  }, [popularIds, visibleItems]);
  const bestsellers = useMemo(() => new Set(popularIds.slice(0, 3)), [popularIds]);

  const stickyOffset = () => (headerRef.current?.offsetHeight ?? 120) + 8;

  // scroll-spy for category tabs
  useEffect(() => {
    if (searchResults || !categories.length) return;
    const top = stickyOffset() + 10;
    const obs = new IntersectionObserver(
      (entries) => {
        if (clickScrolling.current) return;
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveCat((visible[0].target as HTMLElement).dataset.cat || "");
      },
      { rootMargin: `-${top}px 0px -55% 0px` }
    );
    categories.forEach((c) => { const el = document.getElementById(slug(c)); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [categories, searchResults]);
  // keep active tab visible
  useEffect(() => {
    const nav = tabsRef.current;
    const el = nav?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(activeCat)}"]`);
    if (nav && el) nav.scrollTo({ left: el.offsetLeft - nav.clientWidth / 2 + el.offsetWidth / 2, behavior: "smooth" });
  }, [activeCat]);

  // sliding green pill behind the active tab
  // Written straight to the DOM (no React state) so a category change re-renders the page once, not twice.
  const inkRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const measure = () => {
      const el = tabsRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(activeCat)}"]`);
      const ink = inkRef.current;
      if (el && ink) { ink.style.width = `${el.offsetWidth}px`; ink.style.transform = `translate3d(${el.offsetLeft}px,0,0)`; ink.style.opacity = "1"; }
    };
    measure();
    const r = requestAnimationFrame(measure); // after Hindi font swap
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(r); window.removeEventListener("resize", measure); };
  }, [activeCat, categories, searchResults, lang]);

  const jumpTo = (c: string) => {
    setActiveCat(c);
    const el = document.getElementById(slug(c));
    if (!el) return;
    clickScrolling.current = true;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - stickyOffset(), behavior: "smooth" });
    window.setTimeout(() => { clickScrolling.current = false; }, 800);
  };

  // cart
  const add = (id: number) => {
    buzz();
    setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }));
    setLastAdded((l) => [id, ...l.filter((x) => x !== id)].slice(0, 6));
  };
  const remove = (id: number) => setCart((c) => {
    const n = (c[id] || 0) - 1;
    const copy = { ...c };
    if (n <= 0) delete copy[id]; else copy[id] = n;
    return copy;
  });
  const orderKey = useRef<string | null>(null);
  useEffect(() => { orderKey.current = null; }, [cart]); // a changed cart is a new order
  const lines = useMemo(() => Object.entries(cart).map(([id, qty]) => ({ item: items.find((i) => i.id === Number(id))!, qty })).filter((l) => l.item), [cart, items]);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const cartThumbs = useMemo(
    () => lastAdded.filter((id) => cart[id]).map((id) => items.find((i) => i.id === id)).filter((i): i is MenuItem => Boolean(i?.image)).slice(0, 3),
    [lastAdded, cart, items]
  );
  useEffect(() => { if (sheet === "cart" && count === 0) setSheet(null); }, [count, sheet]);

  // ---------- stamp card ----------
  // Looked up through the guest's own last order code (never by phone alone). Last known card is cached
  // so the menu shows it instantly on the next visit.
  const stampsOn = Boolean(shop.stamps);
  const stampNeed = shop.stamps?.needed ?? 6;
  const stampReward = shop.stamps?.reward || t("stampDefaultReward");
  const served0 = order?.status === "COLLECTED";
  const [stampFresh, setStampFresh] = useState(false);
  useEffect(() => {
    if (!stampsOn) return;
    let before = -1;
    try { const c = JSON.parse(safeLS.get("dm_stamp_card") || "null"); if (c && typeof c.stamps === "number") { setStampCard(c); before = c.stamps; } } catch { /* ignore */ }
    const code = served0 && order?.pickupCode ? order.pickupCode : safeLS.get("dm_stamp_code");
    if (!code) return;
    let alive = true;
    fetch(`/api/public/stamps/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.card) return;
        const c: StampCard = { stamps: d.card.stamps, needed: d.card.needed, rewardReady: d.card.rewardReady };
        if (served0 && (c.stamps > before || c.rewardReady)) setStampFresh(true);
        setStampCard(c);
        safeLS.set("dm_stamp_card", JSON.stringify(c));
      })
      .catch(() => { /* offline — keep the cached card */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stampsOn, served0, order?.pickupCode]);

  // ---------- private feedback ----------
  useEffect(() => {
    setFbState(order?.pickupCode && safeLS.get(`dm_fb_${order.pickupCode}`) ? "sent" : "idle");
  }, [order?.pickupCode]);
  const fbBack = useRef<Sheet>(null); // reopen the sheet the guest came from (order status, or none)
  const openFeedback = () => { if (fbState === "sent") return; fbBack.current = sheet === "feedback" ? null : sheet; setFbState("idle"); setSheet("feedback"); };
  const closeFeedback = () => setSheet(fbBack.current);
  async function sendFeedback() {
    if (!fbRating || fbState === "sending") return;
    setFbState("sending");
    try {
      const res = await fetch("/api/public/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: fbRating, message: fbText.trim(), table, orderCode: order?.pickupCode || "", name: name.trim(), phone: phone.replace(/\D/g, "").slice(-10) }),
      });
      if (!res.ok) throw new Error();
      if (order?.pickupCode) safeLS.set(`dm_fb_${order.pickupCode}`, "1");
      setFbState("sent");
      setFbText("");
      window.setTimeout(() => setSheet((sh) => (sh === "feedback" ? fbBack.current : sh)), 1600);
    } catch {
      setFbState("error");
    }
  }

  const upiEnabled = Boolean(shop.upiId);
  const upiLink = (amount: number, code: string) =>
    `upi://pay?pa=${encodeURIComponent(shop.upiId || "")}&pn=${encodeURIComponent(shop.shopName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${table} #${code}`)}`;
  const [billAsked, setBillAsked] = useState(false);
  const askForBill = async () => {
    if (billAsked) return;
    try {
      const res = await fetch("/api/service/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, type: "BILL" }) });
      if (res.ok) setBillAsked(true);
    } catch { /* offline — guest can still use the Bill button */ }
  };

  useEffect(() => {
    if (!order || order.paid || !shop.upiId) { setUpiQr(""); return; }
    QRCode.toDataURL(upiLink(order.total, order.pickupCode), { width: 240, margin: 1, color: { dark: "#111827", light: "#ffffff" } })
      .then(setUpiQr).catch(() => setUpiQr(""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.pickupCode, order?.paid, order?.total, shop.upiId]);

  const now = useNow(Boolean(order) && order?.status !== "COLLECTED" && order?.status !== "CANCELLED");
  const placedAgo = (o: PlacedOrder) => {
    const m = Math.floor((now - new Date(o.createdAt).getTime()) / 60_000);
    return m < 1 ? t("justNow") : t("minAgo", { n: m });
  };

  async function placeOrder() {
    if (placing) return; // a second tap while sending does nothing
    setFormError("");
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (phone.trim() && cleanPhone.length !== 10) { setFormError(t("badPhone")); return; }
    // Same id for every retry of this order: if the network dropped AFTER the kitchen got it,
    // tapping again returns that order instead of sending a second one.
    if (!orderKey.current) orderKey.current = newOrderKey();
    setPlacing(true);
    let res: Response;
    try {
      res = await fetch("/api/public/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table,
          customerName: name.trim(),
          customerPhone: cleanPhone,
          paymentMethod: payMode,
          // UPI is confirmed by staff at billing — never trusted from the phone.
          paymentRef: payMode === "UPI" ? "Guest chose UPI — verify in UPI app" : "",
          paid: false,
          note: note.trim(),
          items: lines.map((l) => ({ productId: l.item.id, quantity: l.qty })),
          clientOrderId: orderKey.current,
        }),
      });
    } catch {
      setFormError(t("offlineTry"));
      setPlacing(false);
      return;
    }
    try {
      const data = await res.json().catch(() => ({}));
      if ((res.status === 404 || res.status === 409) && !/table/i.test(String(data.error || ""))) {
        // a dish was removed / sold out / repriced since the menu loaded: refresh, let the guest re-check
        orderKey.current = null;
        await load();
        throw new Error(t("itemsChanged"));
      }
      if (!res.ok || !data.order) throw new Error(data.error || t("orderFailed"));
      orderKey.current = null;
      const placed: PlacedOrder = {
        id: data.order.id, pickupCode: data.order.pickupCode, table, customerName: data.order.customerName,
        status: data.order.status, total: data.order.total, paid: data.order.paid, paymentMethod: payMode, createdAt: data.order.createdAt,
        lines: lines.map((l) => ({ name: l.item.name, quantity: l.qty, price: l.item.price })),
      };
      safeLS.set("dm_guest_name", name.trim());
      safeLS.set("dm_guest_phone", cleanPhone);
      if (cleanPhone.length === 10) safeLS.set("dm_stamp_code", placed.pickupCode);
      safeLS.set("dm_active_order", JSON.stringify(placed));
      setOrder(placed);
      setCart({});
      setLastAdded([]);
      setNote("");
      setSheet("status");
    } catch (e) {
      setFormError(e instanceof Error ? e.message : t("orderFailed"));
    } finally {
      setPlacing(false);
    }
  }

  // ---------- opening animation ----------
  // on (waiting for menu + cover photo) → brand (logo/name animate in) → leaving (curtain lifts) → off
  const [splash, setSplash] = useState<"on" | "leaving" | "off">("on");
  const [brand, setBrand] = useState(false);
  const firstVisit = useRef<boolean | null>(null);
  useEffect(() => {
    if (firstVisit.current !== null) return; // decided once per page load (dev StrictMode runs effects twice)
    const k = `dm_splash_${table}`;
    try { firstVisit.current = !window.sessionStorage.getItem(k); window.sessionStorage.setItem(k, "1"); } catch { firstVisit.current = true; }
  }, [table]);
  useEffect(() => {
    if (loading || brand) return;
    if (loadError) { setSplash("off"); return; }
    if (!shop.coverImage) { setBrand(true); return; }
    // Start only once the photo is decoded so it fades in whole — but never wait more than 1.2s for it.
    let done = false;
    const go = () => { if (!done) { done = true; setBrand(true); } };
    const im = new Image();
    im.src = shop.coverImage;
    im.decode().then(go, go);
    const tm = window.setTimeout(go, 1200);
    return () => { done = true; window.clearTimeout(tm); };
  }, [loading, loadError, shop.coverImage, brand]);
  useEffect(() => {
    if (!brand || splash !== "on") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hold = reduce ? 350 : firstVisit.current ? 1500 : 650;
    const tm = window.setTimeout(() => setSplash("leaving"), hold);
    return () => window.clearTimeout(tm);
  }, [brand, splash]);
  useEffect(() => {
    if (splash !== "leaving") return;
    const tm = window.setTimeout(() => setSplash("off"), 860);
    return () => window.clearTimeout(tm);
  }, [splash]);
  useEffect(() => {
    if (splash === "off") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [splash]);
  const skipSplash = () => { if (brand && splash === "on") setSplash("leaving"); };
  // Browser tab + Android address bar take the restaurant's name and brand colour.
  useEffect(() => { if (shop.shopName) document.title = `${shop.shopName} · Menu`; }, [shop.shopName]);
  useEffect(() => {
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    if (!metas.length) { const m = document.createElement("meta"); m.name = "theme-color"; document.head.appendChild(m); metas.push(m); }
    metas.forEach((m) => { m.content = "#0F5132"; });
  }, []);
  const initials = shop.shopName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "D";
  const splashEl = splash !== "off" ? (
    <Splash state={splash === "leaving" ? "leaving" : "on"} shop={shop} table={table} brand={brand} initials={initials} t={t} onSkip={skipSplash} />
  ) : null;

  // ---------- states ----------
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F3EC]">
        {splashEl}
        <div key="hero" className="h-[292px] animate-pulse bg-zinc-200 sm:h-[340px] lg:h-[380px]" />{/* same height as the real hero, so nothing jumps when the menu arrives */}
        <div key="skeleton-body" className="mx-auto max-w-2xl px-4 pt-4 md:max-w-4xl xl:max-w-6xl">
          <div className="h-11 animate-pulse rounded-full bg-zinc-200/70" />
          <div className="mt-4 grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-[46px] animate-pulse rounded-xl bg-zinc-200/70" />)}</div>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="mt-3 flex gap-3.5 rounded-2xl border border-[#E7DFD0] bg-white p-3">
              <div className="h-[112px] w-[112px] animate-pulse rounded-xl bg-zinc-100" />
              <div className="flex-1 space-y-2 pt-1"><div className="h-4 w-40 animate-pulse rounded bg-zinc-100" /><div className="h-3 w-full animate-pulse rounded bg-zinc-100" /><div className="h-4 w-16 animate-pulse rounded bg-zinc-100" /></div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white px-8 text-center">
        <p className="text-base font-semibold text-zinc-900">{t("menuNA")}</p>
        <p className="mt-1 text-sm text-zinc-600">{t("menuErr")}</p>
        <button type="button" onClick={load} className="mt-5 h-11 rounded-xl bg-[#0F5132] px-6 text-sm font-semibold text-white">{t("tryAgain")}</button>
      </div>
    );
  }

  const renderItem = (item: MenuItem) => {
    const qty = cart[item.id] || 0;
    const discounted = item.originalPrice > item.price;
    const veg = isVeg(item.name);
    const action = item.available ? (
      <Stepper t={t} qty={qty} onAdd={() => add(item.id)} onRemove={() => remove(item.id)} />
    ) : (
      <span className="flex h-9 items-center rounded-full bg-zinc-100 px-3 text-[12px] font-semibold text-zinc-600 ring-1 ring-zinc-200">{t("soldOut")}</span>
    );
    return (
      <li
        key={item.id}
        className={`dm-sr flex gap-4 rounded-2xl border bg-white p-3.5 transition-[border-color,box-shadow] duration-200 sm:p-4 ${qty ? "border-[#0F5132]/35 shadow-[0_6px_20px_-12px_rgba(15,81,50,0.45)]" : "border-[#E7DFD0] hover:border-zinc-300"}`}
      >
        <div className={`flex min-w-0 flex-1 flex-col ${item.available ? "" : "opacity-60"}`}>
          <div className="flex items-center gap-2">
            <FoodMark veg={veg} />
            {bestsellers.has(item.id) && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#A26A1C]">
                <Flame className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />{t("bestseller")}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-[15.5px] font-semibold leading-snug text-zinc-900">
            {item.image ? (
              <button type="button" onClick={() => openPreview(item)} className="-my-1 py-1 text-left">{item.name}</button>
            ) : <span>{item.name}</span>}
          </h3>
          <p className="mt-1 text-[15px] font-bold text-zinc-900 tabular-nums">
            {money(item.price)}
            {discounted && <span className="ml-1.5 text-[12px] font-normal text-zinc-500 line-through">{money(item.originalPrice)}</span>}
          </p>
          {item.description && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.5] text-zinc-600">{item.description}</p>}
          {!item.image && <div className="mt-auto flex justify-end pt-3">{action}</div>}
        </div>
        {item.image && (
          <div className="relative w-[116px] shrink-0 self-start pb-[18px] sm:w-[128px]">
            <button
              type="button"
              aria-label={t("viewPhoto", { name: item.name })}
              onClick={() => openPreview(item)}
              className="dm-press relative block aspect-square w-full overflow-hidden rounded-xl bg-zinc-100"
            >
              <DishImg src={item.image} alt="" className={`h-full w-full object-cover ${item.available ? "" : "grayscale"}`} />
              {qty > 0 && (
                <span key={qty} aria-hidden="true" className="dm-pop absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#0F5132] px-1.5 text-[11.5px] font-bold text-white shadow">{qty}×</span>
              )}
            </button>
            <div className="absolute inset-x-0 bottom-0 flex justify-center [&>*]:shadow-[0_8px_18px_-8px_rgba(0,0,0,0.35)]">{action}</div>
          </div>
        )}
      </li>
    );
  };

  const step = order ? statusIndex(order.status) : 0;
  const served = order?.status === "COLLECTED";
  const cancelled = order?.status === "CANCELLED";

  const hasCover = Boolean(shop.coverImage);

  // After the food is served: the same three choices for every guest — no star gate, no reward for any of them.
  const rowCls = "dm-press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#FBF7EF]";
  const thanksCard = (
    <div className="dm-rise overflow-hidden rounded-2xl border border-[#E7DFD0] bg-white">
      <div className="px-4 pb-3 pt-4">
        <p className="dm-display text-[19px] leading-tight text-zinc-900">{t("thanksTitle")}</p>
        <p className="mt-1 text-[12.5px] text-zinc-600">{t("thanksSub", { shop: shop.shopName })}</p>
      </div>
      <div className="divide-y divide-[#F0E9DC] border-t border-[#F0E9DC]">
        {shop.googleReviewUrl && (
          <a href={shop.googleReviewUrl} target="_blank" rel="noopener noreferrer" className={rowCls}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FBF3E2] text-[#B8892F]"><Star className="h-4 w-4 fill-current" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-semibold text-zinc-900">{t("rateGoogle")}</span><span className="block text-[12px] text-zinc-600">{t("rateGoogleSub")}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          </a>
        )}
        {shop.instagram && (
          <a href={`https://instagram.com/${encodeURIComponent(shop.instagram)}`} target="_blank" rel="noopener noreferrer" className={rowCls}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F7EDF0] text-[#A13D63]"><InstaGlyph className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold text-zinc-900">{t("followInsta", { h: shop.instagram })}</span><span className="block text-[12px] text-zinc-600">{t("followInstaSub")}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          </a>
        )}
        <button type="button" onClick={openFeedback} disabled={fbState === "sent"} className={`${rowCls} disabled:hover:bg-white`}>
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${fbState === "sent" ? "bg-[#0F5132] text-white" : "bg-[#EAF1EC] text-[#0F5132]"}`}>
            {fbState === "sent" ? <Check className="h-4 w-4" strokeWidth={3} /> : <MessageSquareText className="h-4 w-4" aria-hidden="true" />}
          </span>
          <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-semibold text-zinc-900">{fbState === "sent" ? t("fbSentShort") : t("tellOwner")}</span><span className="block text-[12px] text-zinc-600">{t("tellOwnerSub")}</span></span>
          {fbState !== "sent" && <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );

  // Stamp card strip: invitation before the first stamp, progress after, gold when the reward is ready.
  const stampStrip = stampsOn ? (
    <section aria-label={t("stampTitle")} className={`mt-4 rounded-2xl border p-3.5 ${stampCard?.rewardReady ? "border-[#C9A55C] bg-[#FBF3E2]" : "border-[#E7DFD0] bg-white"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#85622A]">{t("stampTitle")}</p>
          <p className="mt-0.5 text-[14.5px] font-semibold text-zinc-900">
            {stampCard?.rewardReady ? stampReward : stampCard && stampCard.stamps > 0 ? t("stampProgress", { x: stampCard.stamps, n: stampNeed }) : t("stampRule", { n: stampNeed, reward: stampReward })}
          </p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-zinc-600">
            {stampCard?.rewardReady
              ? t("stampReady")
              : stampCard && stampCard.stamps > 0
                ? `${stampFresh && served ? t("stampAdded") + " · " : ""}${stampNeed - stampCard.stamps === 1 ? t("stampToGo1") : t("stampToGo", { n: stampNeed - stampCard.stamps })}`
                : t("stampInvite")}
          </p>
        </div>
      </div>
      <div className="mt-3"><StampDots have={stampCard?.stamps ?? 0} need={stampNeed} fresh={stampFresh} /></div>
    </section>
  ) : null;

  const tableChip = (
    <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-bold text-[#0F5132] shadow-sm">
      <span className="relative flex h-2 w-2 text-[#0F5132]"><span className="dm-ring" /><span className="relative h-2 w-2 rounded-full bg-[#0F5132]" /></span>
      {table}
    </span>
  );
  const langSwitch = (onDark: boolean) => (
    <div role="group" aria-label={t("language")} className={`flex h-8 items-center rounded-full p-0.5 text-[12.5px] font-semibold ${onDark ? "bg-black/50 text-white ring-1 ring-white/15" : "bg-white/10 text-white ring-1 ring-white/20"}`}>
      {(["en", "hi"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => switchLang(l)}
          className={`h-7 rounded-full px-3 transition-colors duration-200 ${lang === l ? "bg-white text-zinc-900" : "text-white/85"}`}>
          {l === "en" ? "English" : "हिंदी"}
        </button>
      ))}
    </div>
  );

  const cartLines = (compact: boolean) => (
    <ul>
      {lines.map(({ item, qty }) => (
        <li key={item.id} className={`flex items-center gap-3 border-b border-zinc-100 ${compact ? "py-3" : "py-3.5"}`}>
          {item.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image} alt="" className={`${compact ? "h-10 w-10" : "h-11 w-11"} shrink-0 rounded-lg object-cover`} />
          ) : <FoodMark veg={isVeg(item.name)} />}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[14px] font-medium"><FoodMark veg={isVeg(item.name)} size={12} /><span className="truncate">{item.name}</span></p>
            <p className="text-[12.5px] text-zinc-600 tabular-nums">{money(item.price * qty)}</p>
          </div>
          <Stepper t={t} size="sm" qty={qty} onAdd={() => add(item.id)} onRemove={() => remove(item.id)} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-h-screen bg-[#F7F3EC] pb-32 text-zinc-900 antialiased lg:pb-16">
      {splashEl}
      {demoFor && (
        <div className="bg-zinc-900 px-4 py-1.5 text-center text-[11.5px] font-medium text-white/85">
          Demo for <span className="font-semibold text-white">{demoFor}</span> · sample menu &amp; photos
        </div>
      )}

      {/* Hero — the restaurant's own photo with its name on it, like the top of a proper restaurant website */}
      {/* key="hero" matches the loading skeleton's hero, so the browser sees the same box (no layout shift) */}
      <div key="hero" className={`relative overflow-hidden ${hasCover ? "bg-zinc-800" : "bg-[#0F5132]"}`}>
        {hasCover && (
          <>
            <div className={`absolute inset-0 ${splash === "on" ? "" : "dm-cover-in"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={coverRef} src={shop.coverImage!} alt="" fetchPriority="high" className="dm-cover absolute inset-0 h-[118%] w-full object-cover object-[50%_60%]" />
            </div>
            <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.4)_0%,rgba(0,0,0,0.06)_28%,rgba(0,0,0,0.22)_55%,rgba(0,0,0,0.8)_100%)]" />
          </>
        )}
        <div className="relative mx-auto flex min-h-[292px] max-w-6xl flex-col px-4 pb-12 pt-3.5 sm:min-h-[340px] sm:px-6 lg:min-h-[380px] lg:pb-14">
          <div className="flex items-center justify-between">{tableChip}{langSwitch(hasCover)}</div>
          <div className={`mt-auto flex items-end gap-3.5 pt-10 text-white sm:gap-5 ${splash === "on" ? "" : "dm-reveal"}`}>
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white text-[19px] font-bold tracking-tight text-[#0F5132] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)] sm:h-[76px] sm:w-[76px] sm:rounded-[22px] sm:text-[24px]">
              {shop.logoImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shop.logoImage} alt="" className="h-full w-full object-contain" />
              ) : initials}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="dm-display text-[30px] leading-[1.05] [text-wrap:balance] sm:text-[42px] lg:text-[48px]">{shop.shopName}</h1>
              <span aria-hidden="true" className="mt-2.5 block h-px w-12 bg-[#D8B86F]" />
              {shop.tagline && <p className="mt-2 line-clamp-2 text-[14px] leading-snug text-white/85 sm:text-[15.5px]">{shop.tagline}</p>}
              <p className="mt-1.5 flex min-w-0 items-center gap-1 text-[12.5px] text-white/70 sm:text-[13.5px]">
                {shop.address1 && <><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{shop.address1}</span><span className="text-white/40">·</span></>}
                <span className="shrink-0">{t("dineIn")}</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <div className={`min-w-0 ${splash === "on" ? "" : "dm-reveal"}`}>
          {/* Table service — floats over the bottom edge of the hero */}
          <section aria-label={t("dineIn")} className="relative z-10 -mt-7 overflow-hidden rounded-2xl border border-[#E7DFD0] bg-white shadow-[0_14px_36px_-22px_rgba(0,0,0,0.45)]">
            <ServiceBar table={table} lang={lang} variant="inline" />
          </section>

          {/* Sticky search + filter + sections */}
          <header ref={headerRef} className="sticky top-0 z-30 -mx-4 border-b border-[#E7DFD0] bg-[#F7F3EC] px-4 pt-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
            <div className="flex items-center gap-2">
              <label className="relative block flex-1">
                <span className="sr-only">{t("search")}</span>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("search")}
                  className="h-11 w-full rounded-full border border-[#E7DFD0] bg-white pl-10 pr-10 text-[14px] outline-none transition-colors duration-200 focus-visible:outline-none placeholder:text-zinc-600 focus:border-[#0F5132]/45"
                />
                {query && (
                  <button type="button" aria-label={t("clearSearch")} onClick={() => setQuery("")} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-zinc-400">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={vegOnly}
                aria-label={t("vegOnlyLabel")}
                onClick={toggleVeg}
                className={`dm-press flex h-11 shrink-0 items-center gap-2 rounded-full border pl-3 pr-2 text-[13px] font-semibold ${vegOnly ? "border-[#1B7F3B]/40 bg-[#1B7F3B]/[0.07] text-[#1B7F3B]" : "border-[#E7DFD0] bg-white text-zinc-700"}`}
              >
                <FoodMark veg />
                {t("vegOnly")}
                <span className={`relative h-5 w-8 rounded-full transition-colors duration-200 ${vegOnly ? "bg-[#1B7F3B]" : "bg-zinc-300"}`} aria-hidden="true">
                  <span className="dm-switch-knob absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow" style={{ transform: vegOnly ? "translateX(12px)" : "none" }} />
                </span>
              </button>
            </div>

            {!searchResults && (
              <nav ref={tabsRef} aria-label={t("sections")} className="dm-tabs no-scrollbar relative -mx-4 mt-3 flex gap-1 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
                <span
                  aria-hidden="true"
                  className="dm-tab-ink pointer-events-none absolute left-0 top-0 h-8 rounded-full bg-[#0F5132]"
                  ref={inkRef}
                  style={{ width: 0, opacity: 0 }}
                />
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    data-tab={c}
                    aria-current={activeCat === c ? "true" : undefined}
                    onClick={() => jumpTo(c)}
                    className={`relative z-[1] h-8 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-300 ${activeCat === c ? "text-white" : "text-zinc-600 hover:text-zinc-900"}`}
                  >
                    {cat(c)}
                  </button>
                ))}
              </nav>
            )}
            {searchResults && <div className="h-3" />}
          </header>

          <main>
            {order && !searchResults && (
              <button
                type="button"
                onClick={() => setSheet("status")}
                className="dm-rise mt-4 block w-full rounded-2xl border border-[#E7DFD0] bg-white p-3.5 text-left shadow-[0_8px_24px_-16px_rgba(0,0,0,0.25)]"
              >
                <span className="flex items-center gap-3">
                  <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${cancelled ? "bg-red-600 text-white" : served ? "bg-[#0F5132] text-white" : "bg-amber-500 text-white"}`}>
                    {!served && !cancelled && <span className="dm-ring text-amber-500" aria-hidden="true" />}
                    <span className="relative">{cancelled ? <X className="h-4 w-4" strokeWidth={3} /> : served ? <Check className="h-4 w-4" strokeWidth={3} /> : step === 1 ? <ChefHat className="h-4 w-4" /> : step === 2 ? <BellRing className="h-4 w-4" /> : <Clock className="h-4 w-4" />}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold text-zinc-900">{cancelled ? t("cancelledTitle") : served ? t("served") : t(STATUS_STEPS[step]?.label ?? "s0")}</span>
                    <span className="block text-[12.5px] text-zinc-600">{t("order")} #{order.pickupCode} · {money(order.total)}</span>
                  </span>
                  <span className="flex items-center text-[13px] font-semibold text-[#0F5132]">{t("track")} <ChevronRight className="h-4 w-4" /></span>
                </span>
                {!cancelled && <span className="mt-3 block"><ProgressLine step={step} served={served} /></span>}
              </button>
            )}

            {served && !searchResults && <div className="mt-3">{thanksCard}</div>}
            {!searchResults && stampStrip}

            {/* Most ordered */}
            {!searchResults && popular.length >= 3 && (
              <section className="pt-6" aria-labelledby="dm-popular">
                <h2 id="dm-popular" className="dm-display text-[22px] leading-tight sm:text-[24px]">{t("mostOrdered")}</h2>
                <p className="text-[12.5px] text-zinc-600">{t("mostOrderedSub")}</p>
                <ul className="dm-snap dm-stagger no-scrollbar -mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 sm:[mask-image:linear-gradient(to_right,#000_90%,transparent)] lg:mx-0 lg:px-0">
                  {popular.map((item, i) => {
                    const qty = cart[item.id] || 0;
                    return (
                      <li key={item.id} className="w-[148px] shrink-0 sm:w-[160px]">
                        <button type="button" onClick={() => openPreview(item)} aria-label={t("viewPhoto", { name: item.name })} className="dm-press relative block aspect-[6/5] w-full overflow-hidden rounded-2xl bg-zinc-200">
                          <DishImg src={item.image!} alt="" eager={i < 3} className="h-full w-full object-cover" />
                          <span aria-hidden="true" className="absolute left-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#FFFDF8]/95 px-1.5 font-[family-name:var(--font-display)] text-[13px] font-semibold text-[#8A6424] shadow-sm">{i + 1}</span>
                          {qty > 0 && <span key={qty} aria-hidden="true" className="dm-pop absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#0F5132] px-1.5 text-[11.5px] font-bold text-white shadow">{qty}×</span>}
                        </button>
                        <p className="mt-2 flex items-start gap-1.5 text-[13.5px] font-semibold leading-snug text-zinc-900">
                          <span className="mt-[2px]"><FoodMark veg={isVeg(item.name)} size={12} /></span>
                          <span className="line-clamp-1">{item.name}</span>
                        </p>
                        <div className="mt-1.5 flex items-center justify-between gap-1">
                          <span className="text-[14px] font-bold tabular-nums">{money(item.price)}</span>
                          <Stepper t={t} size="sm" qty={qty} onAdd={() => add(item.id)} onRemove={() => remove(item.id)} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {searchResults ? (
              <section className="pt-2">
                <p className="pb-3 pt-4 text-[13px] text-zinc-600">{searchResults.length === 1 ? t("result1", { q: query.trim() }) : t("results", { n: searchResults.length, q: query.trim() })}</p>
                {searchResults.length ? <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">{searchResults.map(renderItem)}</ul> : <p className="py-10 text-center text-sm text-zinc-600">{t("noMatch")}</p>}
              </section>
            ) : grouped.length === 0 ? (
              <p className="py-14 text-center text-sm text-zinc-600">{t("noVegHere")}</p>
            ) : (
              grouped.map(({ cat: c, list }) => (
                <section key={c} id={slug(c)} data-cat={c} className="pt-9">
                  <h2 className="flex items-center gap-3">
                    <span className="dm-display text-[22px] leading-tight sm:text-[24px]">{cat(c)}</span>
                    <span className="rounded-full bg-[#EFE5D2] px-2 py-0.5 text-[11.5px] font-semibold text-[#7A6440]">{list.length}</span>
                    <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-[#D9C59D] to-transparent" />
                  </h2>
                  <ul className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">{list.map(renderItem)}</ul>
                </section>
              ))
            )}

            {/* Visit us — the restaurant's own contact block, like the footer of a proper website */}
            <footer className="mt-12">
              <div className="rounded-2xl border border-[#E7DFD0] bg-white p-4 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-5">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0F5132] text-[16px] font-bold text-white ring-1 ring-black/5">
                    {shop.logoImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={shop.logoImage} alt="" loading="lazy" className="h-full w-full bg-white object-contain" />
                    ) : initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-zinc-600">{t("visitUs")}</p>
                    <p className="truncate text-[15.5px] font-bold tracking-[-0.01em]">{shop.shopName}</p>
                    {shop.address1 && <p className="truncate text-[13px] text-zinc-600">{shop.address1}</p>}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-0 sm:flex sm:shrink-0">
                  {shop.phone && (
                    <a href={`tel:${shop.phone}`} className="dm-press inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-[#E7DFD0] px-4 text-[13px] font-semibold text-zinc-800 hover:bg-zinc-50">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {t("callUs")}
                    </a>
                  )}
                  {shop.address1 && (
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shop.shopName}, ${shop.address1}`)}`} target="_blank" rel="noopener noreferrer" className="dm-press inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-[#E7DFD0] px-4 text-[13px] font-semibold text-zinc-800 hover:bg-zinc-50">
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" /> {t("directions")}
                    </a>
                  )}
                  {shop.googleReviewUrl && (
                    <a href={shop.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="dm-press col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#0F5132] px-4 text-[13px] font-semibold text-white hover:bg-[#0c4429] sm:col-span-1">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" /> {t("rateGoogle")}
                    </a>
                  )}
                </div>
              </div>
              <div className="mt-5 text-center text-[12px] leading-relaxed text-zinc-600">
                <p>{t("pricesIn")} <span className="inline-flex items-center gap-1"><FoodMark veg /> {t("veg")}</span> <span className="ml-2 inline-flex items-center gap-1"><FoodMark veg={false} /> {t("nonVeg")}</span></p>
                <p className="mt-1.5 text-zinc-600">{t("poweredBy")}</p>
              </div>
            </footer>
          </main>
        </div>

        {/* Desktop / tablet-landscape: order panel always visible */}
        <aside className="hidden lg:block" aria-label={t("yourOrder")}>
          <div className="sticky top-4 z-10 -mt-7 flex max-h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E7DFD0] bg-white shadow-[0_14px_36px_-24px_rgba(0,0,0,0.35)]">
            <div className="flex items-baseline justify-between border-b border-zinc-100 px-5 py-4">
              <p className="text-[16px] font-bold">{t("yourOrder")}</p>
              <p className="text-[12.5px] text-zinc-600">{table}</p>
            </div>
            {count === 0 ? (
              <div className="flex flex-col items-center px-6 py-10 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-400"><ShoppingBag className="h-5 w-5" /></span>
                <p className="mt-3 text-[14px] font-semibold text-zinc-800">{t("emptyCart")}</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-600">{t("emptyCartSub")}</p>
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto px-5">
                  {cartLines(true)}
                  <label className="mt-3 block pb-4">
                    <span className="text-[12.5px] font-semibold text-zinc-700">{t("cookingNote")} <span className="font-normal text-zinc-500">{t("optional")}</span></span>
                    <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} rows={2} placeholder={t("notePh")}
                      className="mt-1.5 w-full resize-none rounded-xl border border-[#E7DFD0] px-3 py-2 text-[13.5px] outline-none focus-visible:outline-none placeholder:text-zinc-400 focus:border-zinc-500" />
                  </label>
                </div>
                <div className="border-t border-zinc-100 p-4">
                  <div className="mb-3 flex justify-between text-[14px] font-bold"><span>{t("toPay")}</span><span key={total} className="dm-pop tabular-nums">{money(total)}</span></div>
                  <button type="button" onClick={() => setSheet("details")} className="dm-press flex h-12 w-full items-center justify-center gap-1 rounded-xl bg-[#0F5132] text-[15px] font-semibold text-white">
                    {t("continue")} <ChevronRight className="h-4 w-4" />
                  </button>
                  <p className="mt-2 text-center text-[11.5px] text-zinc-500">{t("taxNote")}</p>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Cart bar */}
      {count > 0 && sheet === null && (
        <div className="dm-rise fixed inset-x-0 bottom-0 z-40 lg:hidden bg-gradient-to-t from-[#F6F6F3] via-[#F6F6F3]/90 to-transparent px-4 pb-4 pt-6">
          <button
            key={count}
            type="button"
            onClick={() => setSheet("cart")}
            className="dm-bump mx-auto flex h-[60px] w-full max-w-2xl items-center gap-3 rounded-2xl bg-[#0F5132] pl-3 pr-4 text-white shadow-[0_12px_30px_-10px_rgba(15,81,50,0.6)] transition-transform duration-150 active:scale-[0.98] lg:max-w-lg"
          >
            {cartThumbs.length > 0 && (
              <span className="flex shrink-0 -space-x-3" aria-hidden="true">
                {cartThumbs.map((it) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={it.id} src={it.image!} alt="" className="dm-pop h-9 w-9 rounded-full object-cover ring-2 ring-[#0F5132]" />
                ))}
              </span>
            )}
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[12px] font-medium text-white/75">{count === 1 ? t("itemsAdded", { n: 1 }) : t("itemsAddedPlural", { n: count })}</span>
              <span key={total} className="dm-pop block text-[16px] font-bold tabular-nums">{money(total)}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[15px] font-semibold">{t("viewOrder")} <ChevronRight className="h-4 w-4" /></span>
          </button>
        </div>
      )}

      {/* Dish sheet */}
      <BottomSheet open={previewOpen} onClose={closePreview} label={preview?.name ?? "Dish"}>
        {preview && (
          <div className="overflow-y-auto">
            <div className="relative">
              <DishImg src={preview.image ?? ""} alt={preview.name} eager className="aspect-[4/3] w-full bg-zinc-100 object-cover" />
              <button type="button" aria-label={t("close")} onClick={closePreview} className="dm-press absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow"><X className="h-4 w-4" /></button>
            </div>
            <div className="px-5 pb-6 pt-4">
              <div className="flex items-center gap-2 text-[12px] font-medium text-zinc-600">
                <FoodMark veg={isVeg(preview.name)} />
                {isVeg(preview.name) ? t("veg") : t("nonVeg")}
                {bestsellers.has(preview.id) && (
                  <span className="inline-flex items-center gap-0.5 font-semibold text-[#A26A1C]"><Flame className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />{t("bestseller")}</span>
                )}
              </div>
              <div className="mt-1.5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-[19px] font-bold leading-snug text-zinc-900">{preview.name}</h3>
                  <p className="mt-1 text-[15px] font-semibold tabular-nums text-zinc-800">{money(preview.price)}</p>
                </div>
                <div className="shrink-0 pt-1">
                  {preview.available ? (
                    <Stepper t={t} qty={cart[preview.id] || 0} onAdd={() => add(preview.id)} onRemove={() => remove(preview.id)} />
                  ) : (
                    <span className="text-[13px] font-semibold text-zinc-600">{t("soldOut")}</span>
                  )}
                </div>
              </div>
              {preview.description && <p className="mt-3 text-[14px] leading-relaxed text-zinc-600">{preview.description}</p>}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Cart sheet */}
      <BottomSheet open={sheet === "cart"} onClose={() => setSheet(null)} label={t("yourOrder")}>
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <div>
            <p className="text-[17px] font-bold">{t("yourOrder")}</p>
            <p className="text-[13px] text-zinc-600">{table} · {shop.shopName}</p>
          </div>
          <button type="button" aria-label={t("close")} onClick={() => setSheet(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5">
          {cartLines(false)}
          <label className="mt-4 block">
            <span className="text-[13px] font-semibold text-zinc-700">{t("cookingNote")} <span className="font-normal text-zinc-500">{t("optional")}</span></span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 200))}
              rows={2}
              placeholder={t("notePh")}
              className="mt-1.5 w-full resize-none rounded-xl border border-[#E7DFD0] px-3 py-2.5 text-[14px] outline-none focus-visible:outline-none placeholder:text-zinc-400 focus:border-zinc-500"
            />
          </label>
          <div className="my-4 rounded-xl bg-zinc-50 px-4 py-3 text-[14px]">
            <div className="flex justify-between text-zinc-600"><span>{t("itemTotal")}</span><span className="tabular-nums">{money(total)}</span></div>
            <div className="mt-2 flex justify-between border-t border-[#E7DFD0] pt-2 font-bold"><span>{t("toPay")}</span><span className="tabular-nums">{money(total)}</span></div>
            <p className="mt-1 text-[12px] text-zinc-500">{t("taxNote")}</p>
          </div>
        </div>
        <div className="border-t border-zinc-100 p-4">
          <button type="button" onClick={() => setSheet("details")} className="dm-press flex h-12 w-full items-center justify-between rounded-xl bg-[#0F5132] px-4 text-[15px] font-semibold text-white">
            <span className="tabular-nums">{money(total)}</span>
            <span className="flex items-center gap-1">{t("continue")} <ChevronRight className="h-4 w-4" /></span>
          </button>
        </div>
      </BottomSheet>

      {/* Details sheet */}
      <BottomSheet open={sheet === "details"} onClose={() => setSheet(null)} label={t("confirmOrder")}>
        <div className="flex items-center gap-3 border-b border-zinc-100 px-5 py-4">
          <button type="button" aria-label={t("back")} onClick={() => setSheet("cart")} className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100"><ArrowLeft className="h-4 w-4" /></button>
          <div>
            <p className="text-[17px] font-bold">{t("confirmOrder")}</p>
            <p className="text-[13px] text-zinc-600">{count === 1 ? t("itemsAdded", { n: 1 }) : t("itemsAddedPlural", { n: count })} · {money(total)} · {table}</p>
          </div>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <label className="block">
            <span className="text-[13px] font-semibold text-zinc-700">{t("yourName")} <span className="font-normal text-zinc-500">{t("optional")}</span></span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} placeholder={t("namePh")} autoComplete="name"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E7DFD0] px-3 text-[15px] outline-none focus-visible:outline-none placeholder:text-zinc-400 focus:border-zinc-500" />
          </label>
          <label className="block">
            <span className="text-[13px] font-semibold text-zinc-700">{t("mobile")} <span className="font-normal text-zinc-500">{t("optional")}</span></span>
            <div className="mt-1.5 flex h-11 items-center rounded-xl border border-[#E7DFD0] focus-within:border-zinc-400">
              <span className="border-r border-[#E7DFD0] px-3 text-[15px] text-zinc-600">+91</span>
              <input value={phone} onChange={(e) => setPhone(tenDigits(e.target.value))} inputMode="numeric" autoComplete="tel-national" placeholder={t("mobilePh")}
                className="h-full w-full rounded-r-xl px-3 text-[15px] outline-none focus-visible:outline-none placeholder:text-zinc-400" />
            </div>
            {stampsOn && (
              <span className="mt-1.5 flex items-start gap-1.5 text-[12px] leading-snug text-[#7A6440]">
                <Gift className="mt-px h-3.5 w-3.5 shrink-0 text-[#85622A]" aria-hidden="true" /> {t("stampPhoneHint", { n: stampNeed, reward: stampReward })}
              </span>
            )}
          </label>

          <fieldset>
            <legend className="text-[13px] font-semibold text-zinc-700">{t("payment")}</legend>
            <div className="mt-1.5 space-y-2">
              {([
                { v: "CASH", tt: t("payAfter"), d: t("payAfterD"), Icon: Banknote },
                ...(upiEnabled ? [{ v: "UPI", tt: t("payNow"), d: t("payNowD"), Icon: Smartphone }] : []),
              ] as const).map((o) => (
                <label key={o.v} className={`dm-press flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${payMode === o.v ? "border-[#0F5132] bg-[#0F5132]/[0.04]" : "border-[#E7DFD0]"}`}>
                  <input type="radio" name="pay" className="sr-only" checked={payMode === o.v} onChange={() => setPayMode(o.v as "CASH" | "UPI")} />
                  <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${payMode === o.v ? "border-[#0F5132]" : "border-zinc-300"}`}>
                    {payMode === o.v && <span className="dm-pop h-2 w-2 rounded-full bg-[#0F5132]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold">{o.tt}</span>
                    <span className="block text-[12.5px] text-zinc-600">{o.d}</span>
                  </span>
                  <o.Icon className={`h-5 w-5 shrink-0 ${payMode === o.v ? "text-[#0F5132]" : "text-zinc-400"}`} aria-hidden="true" />
                </label>
              ))}
            </div>
          </fieldset>
          {formError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{formError}</p>}
        </div>
        <div className="border-t border-zinc-100 p-4">
          <button type="button" disabled={placing} onClick={placeOrder}
            className="dm-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0F5132] text-[15px] font-semibold text-white disabled:opacity-70">
            {placing ? <><Loader2 className="h-4 w-4 animate-spin" /> {t("sending")}</> : <>{t("placeOrder")} · {money(total)}</>}
          </button>
          <p className="mt-2 text-center text-[12px] text-zinc-500">{t("straightToKitchen")}</p>
        </div>
      </BottomSheet>

      {/* Order status sheet */}
      <BottomSheet open={sheet === "status" && !!order} onClose={() => setSheet(null)} label={t("orderPlaced")}>
        {order && (
          <>
            <div className="flex items-start justify-between px-5 pb-1 pt-5">
              <div>
                <p className="text-[12.5px] font-medium text-zinc-600">{order.table} · {t("order")} <span className="font-mono font-semibold text-zinc-700">#{order.pickupCode}</span></p>
                <p className={`mt-0.5 text-[20px] font-bold tracking-[-0.01em] ${cancelled ? "text-red-700" : ""}`}>{cancelled ? t("cancelledTitle") : served ? t("enjoy") : t(STATUS_STEPS[step]?.label ?? "s0")}</p>
                <p className="text-[13px] text-zinc-600">{cancelled ? placedAgo(order) : served ? t("served") : `${t(STATUS_STEPS[step]?.hint ?? "s0h")} · ${placedAgo(order)}`}</p>
              </div>
              <button type="button" aria-label={t("close")} onClick={() => setSheet(null)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100"><X className="h-4 w-4" /></button>
            </div>
            {!cancelled && <div className="px-5 pb-4 pt-3"><ProgressLine step={step} served={served} /></div>}
            <div className="flex-1 overflow-y-auto border-t border-zinc-100 px-5 py-5">
              {cancelled && (
                <div className="dm-rise rounded-2xl border border-red-200 bg-red-50 p-4">
                  <p className="text-[14px] leading-snug text-red-800">{t("cancelledSub")}</p>
                  <button type="button" onClick={clearOrder} className="dm-press mt-3 flex h-11 w-full items-center justify-center rounded-xl bg-[#0F5132] text-[14.5px] font-semibold text-white">{t("newOrder")}</button>
                </div>
              )}
              <ol className={`relative ${cancelled ? "hidden" : ""}`}>
                {STATUS_STEPS.map((s, i) => {
                  const done = step > i || served;
                  const current = step === i && !served;
                  return (
                    <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
                      {i < STATUS_STEPS.length - 1 && (
                        <span className="absolute left-[13px] top-7 h-[calc(100%-20px)] w-[2px] overflow-hidden bg-zinc-200">
                          <span className="dm-bar block h-full w-full bg-[#0F5132]" style={{ transform: done ? "none" : "scaleY(0)", transformOrigin: "top" }} />
                        </span>
                      )}
                      <span className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${done ? "bg-[#0F5132] text-white" : current ? "bg-amber-500 text-white" : "bg-zinc-100 text-zinc-400"}`}>
                        {current && <span className="dm-ring text-amber-500" aria-hidden="true" />}
                        <span className="relative">{done ? <Check className="h-4 w-4" strokeWidth={3} /> : <s.Icon className="h-3.5 w-3.5" />}</span>
                      </span>
                      <div className="pt-0.5">
                        <p className={`text-[14.5px] font-semibold ${done || current ? "text-zinc-900" : "text-zinc-500"}`}>{t(s.label)}</p>
                        <p className="text-[12.5px] text-zinc-600">{t(s.hint)}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              {order.lines && order.lines.length > 0 && (
                <div className="mt-5 rounded-xl border border-[#E7DFD0] px-4 py-3">
                  {order.lines.map((l) => (
                    <div key={l.name} className="flex justify-between py-1 text-[13.5px]">
                      <span className="text-zinc-700">{l.quantity} × {l.name}</span>
                      <span className="tabular-nums text-zinc-600">{money(l.price * l.quantity)}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex justify-between border-t border-zinc-100 pt-2 text-[14px] font-bold"><span>{t("total")}</span><span className="tabular-nums">{money(order.total)}</span></div>
                </div>
              )}

              {cancelled ? null : !order.paid ? (
                <div className="mt-5 rounded-2xl border border-[#E7DFD0] p-4">
                  <div className="flex items-baseline justify-between">
                    <p className="text-[14.5px] font-semibold text-zinc-900">{t("payBill")}</p>
                    <p className="text-[15px] font-bold tabular-nums text-zinc-900">{money(order.total)}</p>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-zinc-600">{upiEnabled ? t("payBillUpi") : t("payBillStaff")}</p>
                  {upiEnabled && (
                    <>
                      <a href={upiLink(order.total, order.pickupCode)} onClick={(e) => { if (isDemo) { e.preventDefault(); setUpiDemoNote(true); } }} className="dm-press mt-3 flex h-12 items-center justify-center gap-2 rounded-xl bg-[#0F5132] text-[14.5px] font-semibold text-white">
                        <Smartphone className="h-4 w-4" aria-hidden="true" /> {t("payByUpi", { x: money(order.total) })}
                      </a>
                      <p className="mt-1.5 text-center text-[11.5px] text-zinc-600">GPay · PhonePe · Paytm · {shop.upiId}</p>
                      {upiDemoNote && (
                        <p role="status" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-center text-[12px] leading-snug text-amber-900">
                          Demo only — in your real setup this button opens GPay / PhonePe / Paytm with <b>your own UPI ID</b>, and the money goes straight to your bank.
                        </p>
                      )}
                      {upiQr && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={upiQr} alt="UPI QR code" className="mx-auto mt-3 hidden h-40 w-40 sm:block" />
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={askForBill}
                    disabled={billAsked}
                    className={`dm-press mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-xl border text-[14px] font-semibold ${billAsked ? "border-[#0F5132]/30 bg-[#0F5132]/[0.06] text-[#0F5132]" : "border-zinc-300 bg-white text-zinc-900"}`}
                  >
                    {billAsked ? <><Check className="h-4 w-4" strokeWidth={2.5} /> {t("billComing")}</> : <><Banknote className="h-4 w-4" aria-hidden="true" /> {t("callForBill")}</>}
                  </button>
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-zinc-500">{t("upiTrust")}</p>
                </div>
              ) : (
                <p className="dm-rise mt-5 flex items-center justify-center gap-1.5 text-[13.5px] font-semibold text-[#0F5132]"><Check className="h-4 w-4" strokeWidth={2.5} /> {t("billPaid")}</p>
              )}

              {served && <div className="mt-4">{thanksCard}</div>}
              {served && stampStrip}
            </div>
            {!cancelled && (
              <div className="border-t border-zinc-100 p-4">
                <button type="button" onClick={() => setSheet(null)} className="dm-press h-12 w-full rounded-xl border border-zinc-300 text-[15px] font-semibold text-zinc-900">
                  {t("addMore")}
                </button>
              </div>
            )}
          </>
        )}
      </BottomSheet>

      {/* Private note to the owner — not posted anywhere, no reward */}
      <BottomSheet open={sheet === "feedback"} onClose={closeFeedback} label={t("fbTitle")}>
        <div className="flex items-start justify-between px-5 pb-1 pt-5">
          <div>
            <p className="text-[18px] font-bold tracking-[-0.01em]">{t("fbTitle")}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-zinc-600">{t("fbSub", { shop: shop.shopName })}</p>
          </div>
          <button type="button" aria-label={t("close")} onClick={closeFeedback} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100"><X className="h-4 w-4" /></button>
        </div>
        {fbState === "sent" ? (
          <div className="dm-rise flex flex-col items-center px-6 py-10 text-center">
            <span className="dm-pop flex h-12 w-12 items-center justify-center rounded-full bg-[#0F5132] text-white"><Check className="h-6 w-6" strokeWidth={3} /></span>
            <p className="mt-3 text-[15px] font-semibold text-zinc-900">{t("fbSent")}</p>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              <fieldset>
                <legend className="text-[13px] font-semibold text-zinc-700">{t("fbRate")}</legend>
                <div className="mt-2 flex gap-1.5" role="radiogroup">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={fbRating === n} aria-label={t("starN", { n })} onClick={() => { setFbRating(n); buzz(); }}
                      className="dm-press flex h-12 w-12 items-center justify-center rounded-xl border border-[#E7DFD0] bg-white">
                      <Star className={`h-6 w-6 transition-colors duration-150 ${n <= fbRating ? "fill-amber-400 text-amber-400" : "text-zinc-300"}`} aria-hidden="true" />
                    </button>
                  ))}
                </div>
                {!fbRating && <p className="mt-1.5 text-[12px] text-zinc-500">{t("fbPick")}</p>}
              </fieldset>
              <label className="block">
                <span className="text-[13px] font-semibold text-zinc-700">{t("fbTitle")} <span className="font-normal text-zinc-500">{t("optional")}</span></span>
                <textarea value={fbText} onChange={(e) => setFbText(e.target.value.slice(0, 500))} rows={4} placeholder={t("fbPh")}
                  className="mt-1.5 w-full resize-none rounded-xl border border-[#E7DFD0] px-3 py-2.5 text-[15px] outline-none placeholder:text-zinc-400 focus:border-zinc-500" />
              </label>
              {fbState === "error" && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{t("fbErr")}</p>}
            </div>
            <div className="border-t border-zinc-100 p-4">
              <button type="button" disabled={!fbRating || fbState === "sending"} onClick={sendFeedback}
                className="dm-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0F5132] text-[15px] font-semibold text-white disabled:opacity-50">
                {fbState === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {t("fbSend")}
              </button>
            </div>
          </>
        )}
      </BottomSheet>
    </div>
  );
}

function newOrderKey() {
  try { if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID(); } catch { /* http on a LAN */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

// "+91 98765 43210" / "098765 43210" (typed, pasted or phone autofill) -> "9876543210".
// Taking the first 10 digits instead would silently save a wrong number.
function tenDigits(v: string) {
  const d = v.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) return d.slice(2, 12);
  if (d.length > 10 && d.startsWith("0")) return d.slice(1, 11);
  return d.slice(0, 10);
}

export default function MenuPage() {
  return (
    <div className={display.variable}>
      <Suspense fallback={<div className="fixed inset-0 bg-[#0F5132]" />}>
        <MenuContent />
      </Suspense>
    </div>
  );
}
