import type { Metadata } from "next";
import Link from "next/link";
import { EmailUs, LegalPage, type LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Cancellation and cash on delivery policy · Muhrak",
  description: "How cash on delivery orders work on Muhrak: confirming, cancelling, refused deliveries, problems and returns.",
};

const sections: LegalSection[] = [
  {
    id: "cod",
    title: "How cash on delivery works",
    body: (
      <ul>
        <li>You confirm a seller&apos;s quotation and place the order. Nothing is paid at this point.</li>
        <li>The seller has 48 hours to confirm or decline the order. If they do neither, the order is cancelled and you can order the quotation again while it is valid.</li>
        <li>The seller packs and ships the parts, with the courier and tracking number when they have one.</li>
        <li>
          You pay the seller the order total in cash when the parts arrive. Muhrak does not collect this payment. Check the parts before you pay
          whenever you can.
        </li>
        <li>The seller marks the order delivered and paid. You then confirm you received it, or report a problem.</li>
        <li>If you do neither within 3 days, the order completes by itself.</li>
      </ul>
    ),
  },
  {
    id: "buyer-cancel",
    title: "Cancelling as a buyer",
    body: (
      <ul>
        <li>You can cancel free of charge while the order is waiting for the seller, confirmed or packed: open the order and choose Cancel.</li>
        <li>Once the seller has shipped it, the order can no longer be cancelled from the site. If something is wrong, report a problem instead.</li>
      </ul>
    ),
  },
  {
    id: "seller-cancel",
    title: "When a seller declines",
    body: (
      <p>
        A seller may decline a new order, with a reason you can read on the order. The quotation is then withdrawn; you can ask the seller in chat for a
        new one, or ask other sellers.
      </p>
    ),
  },
  {
    id: "refused",
    title: "Refusing a delivery",
    body: (
      <p>
        If the parts that arrive are not what you ordered, or are damaged, you may refuse them at the door and not pay. The seller marks the order
        refused with a note. Refusing correct parts without a good reason may lead to your account being restricted.
      </p>
    ),
  },
  {
    id: "problems",
    title: "Problems after delivery",
    body: (
      <>
        <p>
          If something is wrong after you paid (wrong part, damaged, missing items, or it never arrived), report a problem from the order page as soon
          as possible, and before the order completes. The order then stays open and Muhrak follows up with you and the seller.
        </p>
        <p>
          Muhrak may decide to complete the order, cancel it, or let it carry on (for example when the seller sends a missing part), and tells both of
          you why.
        </p>
      </>
    ),
  },
  {
    id: "returns",
    title: "Returns and refunds",
    body: (
      <>
        <p>
          Because you pay the seller directly in cash, any refund is paid by the seller. Returns, exchanges and warranties follow the seller&apos;s
          terms in the quotation and Omani consumer protection law. Agree the details with the seller in chat so there is a record.
        </p>
        <p>
          If the seller does not keep to what was agreed, report a problem on the order. Muhrak can step in, and may suspend sellers who do not treat
          buyers fairly.
        </p>
      </>
    ),
  },
  {
    id: "muhrak-cancel",
    title: "When Muhrak cancels an order",
    body: (
      <p>
        Muhrak may cancel an order when it cannot go ahead safely, for example when a seller is suspended. Both sides are emailed the reason. Do not
        pay for, or send, a cancelled order.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Questions",
    body: (
      <p>
        For a problem with a specific order, use Report a problem on the order page so we have all the details. For anything else, <EmailUs subject="Order question" />. See also our{" "}
        <Link href="/terms">Terms and conditions</Link>.
      </p>
    ),
  },
];

export default function CancellationPolicyPage() {
  return (
    <LegalPage
      title="Cancellation and cash on delivery policy"
      intro={<p>Orders on Muhrak are paid in cash on delivery: you pay the seller when the parts arrive. This page explains each step and what happens when plans change.</p>}
      sections={sections}
    />
  );
}
