import Link from "next/link";
import type { ReactNode } from "react";
import { Footer, SiteNav } from "@/components/landing/sections";

/**
 * Public legal and help pages (Day 16, 30 Nov 2026): the site nav, a
 * readable column of text, and the footer. The text is Muhrak's own
 * draft (developer decision, 30 Nov 2026), to be checked by a lawyer
 * before or soon after launch.
 */

export const LEGAL_UPDATED = "30 November 2026";

/** The support address, set per environment (Vercel: NEXT_PUBLIC_SUPPORT_EMAIL). Null until the domain's mailbox exists. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null;

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

export function LegalPage({ title, intro, sections, updated = true }: { title: string; intro: ReactNode; sections: LegalSection[]; updated?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <SiteNav side="buyer" />
      <main className="mx-auto w-full max-w-[760px] flex-1 px-4 pt-10 pb-24 sm:pt-16">
        <h1 className="text-[34px] leading-[1.12] font-medium tracking-[-0.03em] text-ink sm:text-[44px]">{title}</h1>
        {updated ? <p className="mt-3 text-sm text-ink-tertiary">Last updated {LEGAL_UPDATED}</p> : null}
        <div className="mt-6 text-[16px] leading-[1.65] text-ink-secondary">{intro}</div>
        {sections.length > 2 ? (
          <nav aria-label="On this page" className="mt-8 rounded-[18px] bg-black/[0.035] px-5 py-4">
            <p className="text-[13px] font-medium tracking-[0.04em] text-ink-tertiary uppercase">On this page</p>
            <ol className="mt-2 grid gap-1.5 text-[15px] sm:grid-cols-2">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="text-ink-secondary hover:text-ink hover:underline">
                    {index + 1}. {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="mt-10 flex flex-col gap-10">
          {sections.map((section, index) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-6">
              <h2 id={`${section.id}-title`} className="text-[22px] leading-[1.25] font-medium tracking-[-0.01em] text-ink">
                {sections.length > 2 ? `${index + 1}. ` : ""}
                {section.title}
              </h2>
              <div className="legal-body mt-3 flex flex-col gap-3 text-[16px] leading-[1.65] text-ink-secondary [&_a]:text-ink [&_a]:underline [&_li]:pl-1 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
                {section.body}
              </div>
            </section>
          ))}
        </div>
      </main>
      <Footer side="buyer" soft />
    </div>
  );
}

/** "email us at support@…", or the order page when no support address is set yet. */
export function EmailUs({ subject }: { subject?: string }) {
  if (!SUPPORT_EMAIL) {
    return (
      <>
        use the <Link href="/contact">Contact page</Link>
      </>
    );
  }
  const href = `mailto:${SUPPORT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
  return (
    <>
      email us at <a href={href}>{SUPPORT_EMAIL}</a>
    </>
  );
}
