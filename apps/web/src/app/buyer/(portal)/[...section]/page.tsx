import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComingSoon } from "@/components/layout/coming-soon";
import { allSectionSlugs, sectionInfo, sectionLabel } from "@/components/layout/portal-nav";

/** Menu pages that are not built yet. Unknown paths are a real 404. */
/** Pages with their own route folder. */
const BUILT = new Set(["dashboard", "requests", "orders", "settings"]);

export function generateStaticParams() {
  return allSectionSlugs("buyer")
    .filter((slug) => !BUILT.has(slug))
    .map((slug) => ({ section: [slug] }));
}

export default function BuyerSectionPage({ params }: PageProps<"/buyer/[...section]">) {
  return (
    <Suspense fallback={null}>
      <Section params={params} />
    </Suspense>
  );
}

async function Section({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  const title = section[0] ? sectionLabel("buyer", section[0]) : undefined;
  if (!title) notFound();
  const info = sectionInfo("buyer", section[0]!);
  return <ComingSoon side="buyer" title={title} icon={info.icon} section={info.group} />;
}
