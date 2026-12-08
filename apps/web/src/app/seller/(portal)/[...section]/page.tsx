import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComingSoon } from "@/components/layout/coming-soon";
import { allSectionSlugs, sectionInfo, sectionLabel } from "@/components/layout/portal-nav";

/** Pages with their own route folder. */
const BUILT = new Set(["dashboard", "company-profile", "verification", "products", "rfq-inbox", "orders"]);

/** Menu pages that are not built yet. Unknown paths are a real 404. */
export function generateStaticParams() {
  return allSectionSlugs("seller")
    .filter((slug) => !BUILT.has(slug))
    .map((slug) => ({ section: [slug] }));
}

export default function SellerSectionPage({ params }: PageProps<"/seller/[...section]">) {
  return (
    <Suspense fallback={null}>
      <Section params={params} />
    </Suspense>
  );
}

async function Section({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  const title = section[0] ? sectionLabel("seller", section[0]) : undefined;
  if (!title) notFound();
  const info = sectionInfo("seller", section[0]!);
  return <ComingSoon side="seller" title={title} icon={info.icon} section={info.group} />;
}
