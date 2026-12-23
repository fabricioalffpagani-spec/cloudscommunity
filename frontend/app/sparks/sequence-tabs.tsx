import Link from "next/link";
import { HeaderBrand } from "../components/HeaderBrand";
import { MobileProfileLink } from "../components/MobileProfileLink";
import { SearchIcon } from "../components/ui-icons";

export function SequenceTabs({ active }: { active: "sparks" | "sequences" }) {
  return <nav aria-label="Abas de Sparks" className="pointer-events-auto grid w-full grid-cols-[1fr_auto] items-center gap-x-2 gap-y-2 px-4 text-white md:mx-auto md:flex md:max-w-6xl md:justify-between">
    <Link href="/" aria-label="Cloudchats" className="justify-self-start">
      <span className="md:hidden"><HeaderBrand compact /></span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo_clouds.png" alt="" className="hidden size-9 object-contain md:block" />
    </Link>
    <div className="col-span-2 row-start-2 grid grid-cols-2 gap-3 text-center text-sm sm:text-lg md:flex md:gap-5">
      {([["sparks", "/sparks", "Sparks"], ["sequences", "/sparks/sequencias", "Sequências"]] as const).map(([key, href, label]) =>
        <Link key={key} href={href} aria-current={key === active ? "page" : undefined} className={`rounded-sm border-b-[3px] px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-violet-300 md:px-0 md:pb-1 md:pt-0 ${key === active ? "border-purple-400 font-bold" : "border-transparent text-white/70"}`}>{label}</Link>
      )}
    </div>
    <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-2">
      <Link href="/?search=1" aria-label="Pesquisar" className="grid size-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-violet-300"><SearchIcon s={23} /></Link>
      {active === "sequences" && <div className="md:hidden"><MobileProfileLink /></div>}
    </div>
  </nav>;
}
