import Image from "next/image";

export function BrandWordmark({ centered = false, compact = false }: { centered?: boolean; compact?: boolean }) {
  return (
    <span className={`leading-none ${centered ? "text-center" : ""}`} aria-label="Clouds Community">
      <span className={`block font-black text-white ${compact ? "text-[25px] tracking-tight" : "text-[32px] tracking-[0.04em] md:text-[40px]"}`}>
        Clouds
      </span>{" "}
      <span className={`mt-1 block font-semibold uppercase tracking-[0.42em] ${compact ? "text-[7px]" : "text-[9px] md:text-[11px]"} bg-gradient-to-r from-[#8B5CF6] via-[#A855F7] to-[#C084FC] bg-clip-text text-transparent ${centered ? "" : "pl-1.5"}`}>
        Community
      </span>
    </span>
  );
}

export function HeaderBrand({ compact = false }: { compact?: boolean } = {}) {
  return (
    <span className={`inline-flex items-center border-0 ${compact ? "gap-2" : "gap-4"}`} aria-label="Clouds Community">
      <Image
        src="/logo_clouds.png"
        alt="Clouds Community"
        width={compact ? 41 : 64}
        height={compact ? 41 : 64}
        className="object-contain"
        priority
      />
      <BrandWordmark compact={compact} />
    </span>
  );
}

