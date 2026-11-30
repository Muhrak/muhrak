import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/** 404 and error pages (Day 16): the logo, a short message and a way back. Works without a session or the API. */
export function StatusPage({ code, title, text, actions }: { code: string; title: string; text: string; actions: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center bg-white px-4 py-16 text-center">
      <Link href="/" aria-label="Muhrak home" className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <Image src="/auth/muhrak-logo.svg" alt="Muhrak" width={156.357} height={29.8588} priority />
      </Link>
      <p className="mt-14 text-[13px] font-medium tracking-[0.08em] text-ink-tertiary uppercase">{code}</p>
      <h1 className="mt-3 max-w-[560px] text-[32px] leading-[1.15] font-medium tracking-[-0.03em] text-ink sm:text-[40px]">{title}</h1>
      <p className="mt-4 max-w-[460px] text-[16px] leading-[1.55] text-ink-tertiary">{text}</p>
      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">{actions}</div>
    </main>
  );
}

export const solidAction =
  "flex h-12 items-center justify-center rounded-full bg-[#0c0c0d] px-7 text-[15px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50";
export const outlineAction =
  "flex h-12 items-center justify-center rounded-full border-[1.5px] border-[#0c0c0d] px-7 text-[15px] font-semibold text-ink outline-none hover:bg-black/4 focus-visible:ring-3 focus-visible:ring-ring/50";
