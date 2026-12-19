import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, QrCode, Languages, Smartphone, IndianRupee, MessageCircle, BellRing } from "lucide-react";
import { BrandFooter } from "@/components/BrandFooter";
import { HomeAuthRedirect } from "@/components/HomeAuthRedirect";
import { TableQr } from "@/components/landing/TableQr";
import { display, displayItalic } from "@/lib/fonts";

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
const GUEST_MENU = "/menu?table=Table%203";

const FACTS = [
  { icon: Smartphone, label: "No app for guests" },
  { icon: Languages, label: "Hindi & English" },
  { icon: BellRing, label: "Waiter & bill requests" },
  { icon: IndianRupee, label: "Cash & UPI billing" },
];

const OWNER_POINTS = [
  { t: "Live kitchen board", d: "New, cooking, ready, served — every order with its table number." },
  { t: "Table requests", d: "Waiter, water and bill calls pop up on the board, so no table waits." },
  { t: "Your menu, your look", d: "Dishes, prices, photos, logo and cover photo — change them any time." },
  { t: "Billing & sales", d: "Bill in one tap, cash or UPI. See daily sales and your best sellers." },
];

const PHONE_SHOTS = [
  { src: "/landing/menu-1.webp", alt: "Guest menu: restaurant name over its own photo, table service buttons and most ordered dishes" },
  { src: "/landing/menu-2.webp", alt: "Dishes with photos, prices and Add buttons" },
  { src: "/landing/menu-3.webp", alt: "Guest's order with quantities and the total" },
];

/* The printed table stand guests see — with a real QR to the demo menu. */
function TableTent({ className = "" }: { className?: string }) {
  return (
    <div className={`rounded-[20px] bg-[#FFFDF8] p-3 shadow-[0_30px_50px_-24px_rgba(0,0,0,0.6)] ring-1 ring-black/5 ${className}`}>
      <div className="rounded-[13px] border border-[#E7DFD0] px-3 pb-3 pt-2.5 text-center">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#9A7330]">Pahadi Rasoi Cafe</p>
        <p className="lp-serif mt-1 text-[17px] leading-tight text-[#1B2620]">Scan to order</p>
        <div className="relative mx-auto mt-2.5 aspect-square w-full overflow-hidden rounded-md">
          <TableQr className="block h-full w-full" />
          <span aria-hidden="true" className="lp-scan absolute inset-0"><span className="absolute inset-x-0 top-0 h-[3px] bg-[#1F9D57] shadow-[0_0_10px_2px_rgba(31,157,87,0.55)]" /></span>
        </div>
        <p className="mt-2.5 inline-flex h-6 items-center rounded-full bg-[#0F5132] px-2.5 text-[11px] font-semibold text-[#F3E3BF]">Table 3</p>
      </div>
    </div>
  );
}

/* A kitchen order ticket (KOT), the way it lands in the kitchen. */
function KitchenTicket({ className = "" }: { className?: string }) {
  return (
    <div className={`lp-kot rounded-[6px] bg-white px-3.5 pb-3 pt-3 font-mono text-[11.5px] leading-[1.5] text-[#1B2620] shadow-[0_24px_40px_-20px_rgba(0,0,0,0.55)] ${className}`}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-sans text-[11.5px] font-semibold text-[#0F5132]">
          <span className="lp-blip h-1.5 w-1.5 rounded-full bg-[#1F9D57]" aria-hidden="true" /> New order
        </span>
        <span className="text-[#7A7F7B]">just now</span>
      </div>
      <p className="mt-1.5 font-sans text-[15px] font-bold">Table 3</p>
      <div className="my-2 border-t border-dashed border-[#CFC6B4]" />
      <p className="flex justify-between"><span>1× Aloo ke Gutke</span><span>149</span></p>
      <p className="flex justify-between"><span>1× Kadai Chicken</span><span>329</span></p>
      <p className="flex justify-between"><span>1× Masala Chai</span><span>30</span></p>
      <div className="my-2 border-t border-dashed border-[#CFC6B4]" />
      <p className="flex justify-between font-sans text-[13px] font-bold"><span>Total</span><span>₹508</span></p>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className={`${display.variable} ${displayItalic.variable} lp min-h-screen bg-[#F7F3EC] text-[#1B2620] antialiased`}>
      <HomeAuthRedirect />

      {/* ── Hero: the restaurant itself, deep green ───────────────────── */}
      <section className="relative isolate overflow-hidden bg-[#0A3A24] text-[#FBF6EA]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/landing/restaurant.webp" alt="" aria-hidden="true" fetchPriority="high" width={1200} height={670}
          className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_70%] opacity-30" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,#0A3A24_18%,rgba(10,58,36,0.86)_52%,rgba(10,58,36,0.55)_100%)]" />

        <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5" aria-label="DineMitra home">
            <span className="lp-serif flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#F3E3BF] text-[15px] text-[#0A3A24]">D</span>
            <span className="lp-serif text-[21px] tracking-[-0.01em]">DineMitra</span>
          </Link>
          <nav className="flex items-center gap-1 text-[14px] font-medium sm:gap-2">
            <a href="#how" className="hidden rounded-full px-3 py-2 text-white/70 transition-colors hover:text-white md:block">How it works</a>
            <a href="#owners" className="hidden rounded-full px-3 py-2 text-white/70 transition-colors hover:text-white md:block">For owners</a>
            <Link href="/dashboard" className="lp-btn ml-1 rounded-full border border-white/25 px-4 py-2 font-semibold hover:border-white/55">
              Owner login
            </Link>
          </nav>
        </header>

        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-8 sm:px-8 md:grid-cols-[1.05fr_0.95fr] md:gap-6 md:pb-20 md:pt-12 lg:gap-10">
          <div className="lp-in">
            <p className="flex items-center gap-3 text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#D8B86F]">
              <span className="h-px w-8 bg-[#D8B86F]" aria-hidden="true" />
              For restaurants &amp; cafés
            </p>
            <h1 className="lp-serif mt-5 text-[42px] leading-[1.02] tracking-[-0.02em] sm:text-[56px] md:text-[50px] lg:text-[64px]">
              Your menu on every table.
              <span className="lp-italic mt-2 block text-[#E4C784]">Orders, straight to the kitchen.</span>
            </h1>
            <p className="mt-6 max-w-[48ch] text-[16.5px] leading-[1.65] text-white/75 sm:text-[18px]">
              Guests scan the QR on their table, see your dishes with photos in Hindi or English, and order or call a waiter
              from their own phone. You see every order live.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
              <Link href={GUEST_MENU}
                className="lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#F3E3BF] px-6 text-[15px] font-semibold text-[#0A3A24] hover:bg-[#F8ECD2]">
                Open the guest menu <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/orders"
                className="lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/25 px-6 text-[15px] font-semibold hover:border-white/55 hover:bg-white/[0.04]">
                See the kitchen board
              </Link>
            </div>
          </div>

          {/* Table stand → guest's phone → kitchen ticket: the whole product in one picture */}
          <div className="relative mx-auto h-[440px] w-full max-w-[420px] sm:h-[520px] md:max-w-[460px]">
            <div className="lp-phone absolute left-1/2 top-0 w-[214px] -translate-x-[38%] rounded-[38px] bg-[#0B0F0D] p-[8px] shadow-[0_40px_80px_-28px_rgba(0,0,0,0.75)] ring-1 ring-white/10 sm:w-[252px] sm:rounded-[42px] sm:p-[9px]">
              <div className="relative aspect-[390/844] overflow-hidden rounded-[30px] bg-[#F7F3EC] sm:rounded-[34px]">
                {PHONE_SHOTS.map((s, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={s.src} src={s.src} alt={s.alt} width={600} height={1298}
                    loading={i === 0 ? "eager" : "lazy"} decoding="async" fetchPriority={i === 0 ? "high" : "auto"}
                    className={`lp-shot lp-shot-${i + 1} absolute inset-0 h-full w-full object-cover object-top`} />
                ))}
              </div>
            </div>
            <div className="lp-tent absolute bottom-6 left-0 w-[138px] sm:bottom-10 sm:w-[158px]">
              <TableTent className="-rotate-[5deg]" />
            </div>
            <div className="lp-ticket absolute bottom-0 right-0 w-[168px] sm:right-[-8px] sm:w-[190px]">
              <KitchenTicket className="rotate-[3deg]" />
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-3 px-5 py-5 text-[13.5px] text-white/75 sm:px-8 md:grid-cols-4">
            {FACTS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0 text-[#D8B86F]" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <main>
        {/* ── How it works: three real moments ─────────────────────────── */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-4 px-5 py-16 sm:px-8 lg:py-24">
          <div className="dm-sr flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <h2 className="lp-serif max-w-[18ch] text-[32px] leading-[1.08] tracking-[-0.015em] sm:text-[42px]">
              From table to kitchen, <span className="lp-italic text-[#9A7330]">in three taps</span>
            </h2>
            <p className="max-w-[38ch] text-[15.5px] leading-[1.6] text-[#5E6660]">Nothing to install, nothing to learn. If a guest can open their camera, they can order.</p>
          </div>

          <ol className="mt-10 grid gap-5 md:grid-cols-3 md:gap-6">
            <li className="dm-sr group">
              <div className="relative aspect-[16/10] overflow-hidden md:aspect-[4/3] rounded-2xl bg-[#0A3A24]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/restaurant.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" width={1200} height={670}
                  className="absolute inset-0 h-full w-full object-cover object-[50%_85%] opacity-60" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <TableTent className="w-[104px] -rotate-[4deg] md:w-[122px]" />
                </div>
              </div>
              <StepText n="1" t="Scan the table QR" d="The menu opens in the phone's browser — no app, no sign-up, no waiting for a card." />
            </li>
            <li className="dm-sr group">
              <div className="relative aspect-[16/10] overflow-hidden md:aspect-[4/3] rounded-2xl bg-[#EDE4D3]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/menu-2.webp" alt="Dishes with photos, prices and Add buttons on a phone" loading="lazy" decoding="async" width={600} height={1298}
                  className="absolute left-1/2 top-5 w-[46%] md:top-6 md:w-[58%] -translate-x-1/2 rounded-t-[22px] shadow-[0_20px_40px_-20px_rgba(10,30,20,0.5)] ring-[6px] ring-[#111512] transition-transform duration-500 ease-out group-hover:-translate-y-1.5" />
              </div>
              <StepText n="2" t="Order from the seat" d="Photos, veg filter, Hindi or English. Guests can also call a waiter or ask for the bill." />
            </li>
            <li className="dm-sr group">
              <div className="relative aspect-[16/10] overflow-hidden md:aspect-[4/3] rounded-2xl border border-[#E2D9C7] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/kitchen.webp" alt="Kitchen board columns with orders by table" loading="lazy" decoding="async" width={1600} height={1000}
                  className="absolute inset-0 h-full w-full origin-[59%_18%] scale-[1.6] object-cover object-[59%_18%]" />
              </div>
              <StepText n="3" t="Kitchen gets it live" d="The order lands on the kitchen board with the table number. Serve it and bill in one tap." />
            </li>
          </ol>
        </section>

        {/* ── For the owner ─────────────────────────────────────────────── */}
        <section id="owners" className="scroll-mt-4 border-y border-[#E7DFD0] bg-[#FFFDF8]">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-14 lg:py-24">
            <figure className="dm-sr relative order-2 overflow-hidden rounded-2xl border border-[#E2D9C7] bg-white shadow-[0_30px_60px_-34px_rgba(10,30,20,0.45)] lg:order-1">
              <div className="flex h-8 items-center gap-1.5 border-b border-[#EEE7DA] bg-[#FBF8F2] px-3.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E3D9C6]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#E3D9C6]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#E3D9C6]" />
                <span className="ml-auto flex items-center gap-1.5 text-[11px] font-semibold text-[#0F5132]">
                  <span className="lp-blip h-1.5 w-1.5 rounded-full bg-[#1F9D57]" /> Live
                </span>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/kitchen.webp" alt="Kitchen board with new, cooking, ready and served orders by table" width={1600} height={1000} loading="lazy" decoding="async" className="block w-full" />
            </figure>
            <div className="dm-sr order-1 lg:order-2">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-[#9A7330]">For the owner</p>
              <h2 className="lp-serif mt-4 text-[32px] leading-[1.08] tracking-[-0.015em] sm:text-[40px]">
                Run the whole floor <span className="lp-italic text-[#9A7330]">from one screen</span>
              </h2>
              <dl className="mt-8 divide-y divide-[#EEE7DA] border-y border-[#EEE7DA]">
                {OWNER_POINTS.map((p) => (
                  <div key={p.t} className="flex gap-3.5 py-4">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0F5132]">
                      <Check className="h-3 w-3 text-[#F3E3BF]" strokeWidth={3} aria-hidden="true" />
                    </span>
                    <div>
                      <dt className="text-[15.5px] font-semibold">{p.t}</dt>
                      <dd className="mt-0.5 text-[14.5px] leading-[1.55] text-[#5E6660]">{p.d}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* ── Closing ───────────────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="dm-sr relative overflow-hidden rounded-[28px] bg-[#0A3A24] px-6 py-12 text-center text-[#FBF6EA] sm:px-12 sm:py-16">
            <QrCode aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 text-white/[0.04]" strokeWidth={1.2} />
            <span className="mx-auto block h-px w-12 bg-[#D8B86F]" aria-hidden="true" />
            <h2 className="lp-serif mx-auto mt-6 max-w-[18ch] text-[32px] leading-[1.08] tracking-[-0.015em] sm:text-[46px]">
              Put your menu <span className="lp-italic text-[#E4C784]">on the table.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-[46ch] text-[16px] leading-[1.65] text-white/75 sm:text-[17px]">
              Your dishes, photos and logo, set up for you. Print the table QR codes and you&apos;re ready to take orders.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              {WA_LINK ? (
                <a href={WA_LINK} target="_blank" rel="noopener noreferrer" className="lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#F3E3BF] px-6 text-[15px] font-semibold text-[#0A3A24] hover:bg-[#F8ECD2]">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> Talk to us on WhatsApp
                </a>
              ) : null}
              <Link href={GUEST_MENU} className={`lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold ${WA_LINK ? "border border-white/25 hover:border-white/55" : "bg-[#F3E3BF] text-[#0A3A24] hover:bg-[#F8ECD2]"}`}>
                Open the guest menu <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 pb-8 sm:flex-row sm:justify-between sm:px-8">
        <span className="lp-serif text-[17px]">DineMitra</span>
        <BrandFooter />
      </footer>
    </div>
  );
}

function StepText({ n, t, d }: { n: string; t: string; d: string }) {
  return (
    <div className="mt-5 flex gap-4">
      <span className="lp-serif flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D9CBB0] text-[16px] text-[#9A7330]">{n}</span>
      <div>
        <h3 className="text-[17px] font-semibold">{t}</h3>
        <p className="mt-1.5 text-[15px] leading-[1.6] text-[#5E6660]">{d}</p>
      </div>
    </div>
  );
}
