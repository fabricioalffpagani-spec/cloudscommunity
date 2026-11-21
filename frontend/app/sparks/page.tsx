"use client";

import Link from "next/link";
import { useState } from "react";
import { SearchModal } from "../components/SearchModal";
import { MobileAppNav, MobileFeedHeader } from "../components/MobileAppChrome";

function SparkBoltIcon({ s = 28 }: { s?: number }) {
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
    </svg>
  );
}

export default function SparksPage() {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <div
      className="flex h-[100dvh] min-h-screen flex-col overflow-hidden text-white"
      style={{
        background:
          "radial-gradient(ellipse at 50% 30%, rgba(40,10,120,0.60) 0%, rgba(12,4,40,0.98) 45%, #030208 100%)",
      }}
    >
      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
      <MobileFeedHeader onSearch={() => setSearchOpen(true)} />

      <main className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto w-full max-w-[860px] px-4 pb-28 pt-6 md:px-6 md:py-10">
          <div className="mb-8 flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#A855F7]/30 bg-[#A855F7]/15 text-[#C084FC]">
              <SparkBoltIcon s={24} />
            </div>
            <div>
              <h1
                className="text-[32px] font-extrabold tracking-tight text-white md:text-[42px]"
                style={{
                  fontFamily:
                    "'Space Grotesk', 'DM Sans', system-ui, sans-serif",
                }}
              >
                Sparks
              </h1>
              <p className="mt-0.5 text-[15px] text-white/55">
                Ideias rápidas e faíscas para acender novas conversas na
                comunidade.
              </p>
            </div>
          </div>

          <section className="flex flex-col items-center justify-center rounded-[24px] border border-white/[0.08] bg-[#100828]/80 px-6 py-16 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#A855F7]/30 bg-[#A855F7]/15 text-[#C084FC]">
              <SparkBoltIcon s={32} />
            </div>
            <h2 className="text-[20px] font-bold text-white">
              Sparks está chegando
            </h2>
            <p className="mt-2 max-w-[420px] text-[14px] leading-relaxed text-white/55">
              Em breve você poderá explorar e interagir com Sparks por aqui.
              Enquanto isso, acompanhe as conversas que estão acontecendo agora.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#9333EA] px-6 py-2.5 text-[14px] font-bold text-white transition hover:bg-[#A855F7]"
            >
              Ir para Converse ao vivo
            </Link>
          </section>
        </div>
      </main>

      <MobileAppNav active="sparks" />
    </div>
  );
}
