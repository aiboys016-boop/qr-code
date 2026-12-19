import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, QrCode, UtensilsCrossed, ChefHat, MessageCircle } from "lucide-react";
import { BrandFooter } from "@/components/BrandFooter";
import { HomeAuthRedirect } from "@/components/HomeAuthRedirect";
import { display } from "@/lib/fonts";

const title = "DineMitra — QR menu & table ordering for restaurants";
const description =
  "Guests scan the QR on their table, see your dishes with photos in Hindi or English, and order or call a waiter from their phone. Orders reach the kitchen and counter live.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, url: "/" },
  twitter: { title, description },
};

// Optional sales WhatsApp number (digits with country code, e.g. 919876543210). Hidden when not set.
const WHATSAPP = (process.env.NEXT_PUBLIC_CONTACT_WHATSAPP || "").replace(/\D/g, "");
const WA_LINK = WHATSAPP
  ? `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hi, I would like DineMitra for my restaurant.")}`
  : "";
const GUEST_MENU = "/menu?table=Table%201";

const STEPS = [
  { n: "01", icon: QrCode, title: "Guest scans the table QR", body: "The menu opens in the phone's browser — no app, no sign-up." },
  { n: "02", icon: UtensilsCrossed, title: "Orders from their seat", body: "Photos, Hindi or English, veg filter. Call the waiter, ask for water or the bill." },
  { n: "03", icon: ChefHat, title: "Kitchen sees it instantly", body: "The order lands on the kitchen board with the table number. Bill it in one tap." },
];

const OWNER_POINTS = [
  "Live kitchen board — new, cooking, ready, served",
  "Waiter, water and bill requests with the table number",
  "Your own dishes, prices, photos, logo and cover — change them any time",
  "Cash and UPI billing, daily sales and best-selling dishes",
];

const PHONE_SHOTS = [
  { src: "/landing/menu-1.webp", alt: "Guest menu: restaurant name over its own photo, table service buttons and most ordered dishes" },
  { src: "/landing/menu-2.webp", alt: "Dishes with photos, prices and Add buttons" },
  { src: "/landing/menu-3.webp", alt: "Guest's order with quantities and the total" },
];

export default function HomePage() {
  return (
    <div className={`${display.variable} lp min-h-screen bg-[#F7F3EC] text-[#1B2620] antialiased`}>
      <HomeAuthRedirect />

      {/* Header */}
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="DineMitra home">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#0F5132] text-[15px] text-[#F3E3BF] lp-serif">D</span>
          <span className="lp-serif text-[21px] tracking-[-0.01em]">DineMitra</span>
        </Link>
        <nav className="flex items-center gap-1 text-[14px] font-medium sm:gap-2">
          <a href="#how" className="hidden rounded-full px-3 py-2 text-[#4B5450] hover:text-[#1B2620] md:block">How it works</a>
          <a href="#owners" className="hidden rounded-full px-3 py-2 text-[#4B5450] hover:text-[#1B2620] md:block">For owners</a>
          <Link href="/dashboard" className="ml-1 rounded-full border border-[#1B2620]/15 px-4 py-2 font-semibold hover:border-[#1B2620]/35">
            Owner login
          </Link>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-8 sm:px-8 md:grid-cols-[1.1fr_0.9fr] md:gap-8 md:pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:pb-24">
          <div className="lp-in">
            <p className="flex items-center gap-3 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-[#9A7330]">
              <span className="h-px w-8 bg-[#C9A55E]" aria-hidden="true" />
              QR menu · Table ordering · Billing
            </p>
            <h1 className="lp-serif mt-5 max-w-[15ch] text-[40px] leading-[1.04] tracking-[-0.02em] [text-wrap:balance] sm:text-[52px] md:text-[46px] lg:text-[60px]">
              Your menu on every table. Every order, straight to the kitchen.
            </h1>
            <p className="mt-6 max-w-[52ch] text-[16.5px] leading-[1.65] text-[#4B5450] sm:text-[18px]">
              Guests scan the QR on their table, browse your dishes with photos in Hindi or English, and order or call a
              waiter from their own phone. No app to install, no waiting for a menu card.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
              <Link
                href={GUEST_MENU}
                className="lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#0F5132] px-6 text-[15px] font-semibold text-white shadow-[0_10px_24px_-12px_rgba(15,81,50,0.8)] hover:bg-[#0C4329]"
              >
                Open the guest menu <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/orders"
                className="lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#1B2620]/15 bg-[#FFFDF8] px-6 text-[15px] font-semibold hover:border-[#1B2620]/35"
              >
                See the kitchen board
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] text-[#4B5450]">
              {["No app for guests", "Hindi & English", "Works on any phone"].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#0F5132]" strokeWidth={2.5} aria-hidden="true" />
                  {x}
                </li>
              ))}
            </ul>
          </div>

          {/* Real screens from the guest menu, cross-fading inside a phone */}
          <div className="relative mx-auto w-full max-w-[460px] md:max-w-none">
            <div aria-hidden="true" className="absolute inset-y-8 left-0 right-[22%] overflow-hidden rounded-[28px] sm:right-[30%]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/restaurant.webp" alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-[#0A3A24]/25" />
            </div>
            <div className="lp-phone relative ml-auto mr-2 w-[248px] rounded-[42px] bg-[#111512] p-[9px] shadow-[0_40px_80px_-30px_rgba(10,30,20,0.55)] sm:mr-6 sm:w-[276px]">
              <div className="relative aspect-[390/844] overflow-hidden rounded-[34px] bg-[#F7F3EC]">
                {PHONE_SHOTS.map((s, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={s.src}
                    src={s.src}
                    alt={s.alt}
                    width={600}
                    height={1298}
                    loading={i === 0 ? "eager" : "lazy"}
                    fetchPriority={i === 0 ? "high" : "auto"}
                    className={`lp-shot lp-shot-${i + 1} absolute inset-0 h-full w-full object-cover object-top`}
                  />
                ))}
              </div>
            </div>
            <div className="lp-ticket absolute bottom-2 left-2 w-[214px] rounded-2xl border border-[#E7DFD0] bg-[#FFFDF8] p-3.5 shadow-[0_20px_40px_-20px_rgba(10,30,20,0.45)] sm:left-0">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F5132]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#1F9D57]" aria-hidden="true" /> New order
                </span>
                <span className="text-[11.5px] text-[#7A7F7B]">just now</span>
              </div>
              <p className="mt-1.5 text-[15px] font-bold">Table 3 · ₹508</p>
              <p className="mt-0.5 text-[12px] leading-snug text-[#5E6660]">1× Aloo ke Gutke, 1× Kadai Chicken, 1× Masala Chai</p>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="border-y border-[#E7DFD0] bg-[#FFFDF8]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="lp-serif max-w-[22ch] text-[30px] leading-tight tracking-[-0.015em] sm:text-[38px]">From the table to the kitchen in three steps</h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
              {STEPS.map(({ n, icon: Icon, title: t, body }) => (
                <li key={n} className="dm-sr border-t border-[#E7DFD0] pt-6">
                  <div className="flex items-center justify-between">
                    <span className="lp-serif text-[34px] leading-none text-[#B08A43]">{n}</span>
                    <Icon className="h-5 w-5 text-[#0F5132]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-[17px] font-semibold">{t}</h3>
                  <p className="mt-2 text-[15px] leading-[1.6] text-[#5E6660]">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Owner side */}
        <section id="owners" className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-24">
          <div className="dm-sr">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.18em] text-[#9A7330]">For the owner</p>
            <h2 className="lp-serif mt-4 text-[30px] leading-tight tracking-[-0.015em] sm:text-[38px]">Run the floor from one screen</h2>
            <ul className="mt-7 space-y-4">
              {OWNER_POINTS.map((x) => (
                <li key={x} className="flex gap-3 text-[15.5px] leading-[1.55]">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0F5132]/10">
                    <Check className="h-3 w-3 text-[#0F5132]" strokeWidth={3} aria-hidden="true" />
                  </span>
                  {x}
                </li>
              ))}
            </ul>
          </div>
          <figure className="dm-sr overflow-hidden rounded-2xl border border-[#E2D9C7] bg-white shadow-[0_30px_60px_-34px_rgba(10,30,20,0.45)]">
            <div className="flex h-8 items-center gap-1.5 border-b border-[#EEE7DA] bg-[#FBF8F2] px-3.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#E3D9C6]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#E3D9C6]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#E3D9C6]" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/kitchen.webp" alt="Kitchen board with new, cooking, ready and served orders by table" width={1600} height={1000} loading="lazy" className="block w-full" />
          </figure>
        </section>

        {/* Closing band */}
        <section className="relative overflow-hidden bg-[#0A3A24] text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/restaurant.webp" alt="" loading="lazy" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-35" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#0A3A24] via-[#0A3A24]/85 to-[#0A3A24]/40" />
          <div className="relative mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
            <span className="block h-px w-12 bg-[#D8B86F]" aria-hidden="true" />
            <h2 className="lp-serif mt-6 max-w-[18ch] text-[32px] leading-[1.1] tracking-[-0.015em] sm:text-[44px]">Put your menu on the table.</h2>
            <p className="mt-4 max-w-[46ch] text-[16px] leading-[1.65] text-white/75 sm:text-[17px]">
              Your dishes, photos and logo, set up for you. Print the table QR codes and you&apos;re ready to take orders.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {WA_LINK ? (
                <a href={WA_LINK} target="_blank" rel="noopener noreferrer" className="lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#F3E3BF] px-6 text-[15px] font-semibold text-[#0A3A24] hover:bg-[#F7EBD0]">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> Talk to us on WhatsApp
                </a>
              ) : null}
              <Link href={GUEST_MENU} className={`lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold ${WA_LINK ? "border border-white/25 hover:border-white/50" : "bg-[#F3E3BF] text-[#0A3A24] hover:bg-[#F7EBD0]"}`}>
                Open the guest menu <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 py-8 sm:flex-row sm:justify-between sm:px-8">
        <span className="lp-serif text-[17px]">DineMitra</span>
        <BrandFooter />
      </footer>
    </div>
  );
}
