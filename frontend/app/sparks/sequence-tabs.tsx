import Link from "next/link";
import { MobileProfileLink } from "../components/MobileProfileLink";
import { SearchIcon } from "../components/ui-icons";

export function SequenceTabs({ active }: { active: "sparks" | "sequences" }) {
  return <nav aria-label="Abas de Sparks" className="pointer-events-auto flex w-full items-center justify-between gap-2 px-3 text-white sm:px-4 md:mx-auto md:max-w-6xl">
    <Link href="/" aria-label="Cloudchats"><img src="/logo_clouds.png" alt="" className="size-9 object-contain" /></Link>
    <div className="flex gap-3 text-sm sm:gap-5 sm:text-lg">
      {([["sparks", "/sparks", "Sparks"], ["sequences", "/sparks/sequencias", "Sequências"]] as const).map(([key, href, label]) =>
        <Link key={key} href={href} aria-current={key === active ? "page" : undefined} className={key === active ? "border-b-[3px] border-purple-400 pb-1 font-bold" : "pb-1 text-white/70"}>{label}</Link>
      )}
    </div>
    <div className="flex shrink-0 items-center">
      <Link href="/?search=1" aria-label="Pesquisar"><SearchIcon s={23} /></Link>
      {active === "sequences" && <div className="md:hidden"><MobileProfileLink /></div>}
    </div>
  </nav>;
}
