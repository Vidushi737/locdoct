export function LiquidDropBackdrop({ subtle = false }: { subtle?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${subtle ? "opacity-55" : "opacity-80"}`}
    >
      {/* Floating organic liquid droplets */}
      <span
        className="absolute left-[8%] top-[14%] h-24 w-24 animate-liquid-morph bg-gradient-to-br from-teal-300/20 via-cyan-300/15 to-transparent blur-sm motion-reduce:animate-none"
      />
      <span
        className="absolute right-[10%] top-[22%] h-16 w-16 animate-droplet-float rounded-[62%_38%_52%_48%/54%_46%_54%_46%] border border-cyan-300/20 bg-gradient-to-br from-cyan-300/20 to-amber-200/15 backdrop-blur-md motion-reduce:animate-none"
        style={{ animationDelay: "-1.5s" }}
      />
      <span
        className="absolute bottom-[18%] left-[18%] h-12 w-12 animate-droplet-float rounded-[48%_52%_64%_36%/42%_58%_42%_58%] border border-rose-200/20 bg-gradient-to-br from-rose-300/15 to-amber-200/15 motion-reduce:animate-none"
        style={{ animationDelay: "-3.2s" }}
      />
      <span
        className="absolute bottom-[12%] right-[16%] h-28 w-28 animate-liquid-morph bg-gradient-to-tr from-violet-400/15 via-teal-300/15 to-amber-200/10 blur-md motion-reduce:animate-none"
        style={{ animationDelay: "-4.5s" }}
      />
    </div>
  );
}

export function HeadingDropletAccent() {
  return (
    <span aria-hidden="true" className="relative inline-flex items-center gap-1.5 align-middle">
      <span className="h-3 w-3 animate-droplet-float rounded-[58%_42%_60%_40%/46%_54%_46%_54%] bg-gradient-to-br from-cyan-300 to-teal-400 shadow-sm shadow-cyan-400/40 motion-reduce:animate-none" />
      <span
        className="h-2 w-2 animate-droplet-float rounded-full bg-amber-300/80 motion-reduce:animate-none"
        style={{ animationDelay: "-2s" }}
      />
    </span>
  );
}

export function SectionDropletDivider() {
  return (
    <div aria-hidden="true" className="relative mx-auto flex max-w-5xl items-center justify-center py-6">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-white/15 to-cyan-300/30" />
      <div className="mx-4 flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-amber-300/60" />
        <span className="h-4 w-4 animate-liquid-morph bg-gradient-to-br from-cyan-300/80 to-teal-400/80 shadow-glow-cyan motion-reduce:animate-none" />
        <span className="h-2 w-2 rounded-full bg-violet-300/60" />
      </div>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-white/15 to-cyan-300/30" />
    </div>
  );
}
