import Link from "next/link";
import { MobileProfileLink } from "../components/MobileProfileLink";
import { SearchIcon } from "../components/ui-icons";

export function SequenceTabs({ active }: { active: "sparks" | "sequences" }) {
  return <nav aria-label="Abas de Sparks" className="pointer-events-auto grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 text-white md:mx-auto md:flex md:max-w-6xl md:justify-between">
    <div className="grid min-w-0 grid-cols-2 gap-2 text-center text-sm sm:text-lg md:flex md:gap-5">
      {([["sparks", "/sparks", "Sparks"], ["sequences", "/sparks/sequencias", "Sequências"]] as const).map(([key, href, label]) =>
        <Link key={key} href={href} aria-current={key === active ? "page" : undefined} className={`rounded-sm border-b-[3px] px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-violet-300 md:px-0 md:pb-1 md:pt-0 ${key === active ? "border-purple-400 font-bold" : "border-transparent text-white/70"}`}>{label}</Link>
      )}
    </div>
    <div className="flex shrink-0 items-center gap-2">
      <Link href="/?search=1" aria-label="Pesquisar" className="grid size-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-violet-300"><SearchIcon s={23} /></Link>
      {active === "sequences" && <div className="md:hidden"><MobileProfileLink /></div>}
    </div>
  </nav>;
}
