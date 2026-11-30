import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, SUPPORT_EMAIL, type LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Contact us · Muhrak",
  description: "How to reach the Muhrak team: order problems, seller verification, accounts and privacy.",
};

const sections: LegalSection[] = [
  {
    id: "orders",
    title: "A problem with an order",
    body: (
      <p>
        Open the order (<Link href="/buyer/orders">buyers</Link> · <Link href="/seller/orders">sellers</Link>) and choose Report a problem. It reaches
        the Muhrak team with all the order details, and stops the order from completing until we have looked at it. You can also talk to the other
        side in chat.
      </p>
    ),
  },
  {
    id: "sellers",
    title: "Selling on Muhrak",
    body: (
      <p>
        Want to sell? Start at <Link href="/sell">Sell on Muhrak</Link>. Questions about your verification are answered on your Verification page in
        the Seller Centre; for anything else, see below.
      </p>
    ),
  },
  {
    id: "other",
    title: "Everything else",
    body: (
      <p>
        Accounts, a suspended account, privacy requests, or feedback:{" "}
        {SUPPORT_EMAIL ? (
          <>
            email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from the email address of your account so we can find it.
          </>
        ) : (
          <>our support email address will be listed here very soon. Until then, signed-in buyers and sellers can reach us through Report a problem on an order.</>
        )}{" "}
        Never send us your password or a sign-in code; Muhrak will never ask for them.
      </p>
    ),
  },
];

export default function ContactPage() {
  return (
    <LegalPage
      title="Contact us"
      updated={false}
      intro={
        SUPPORT_EMAIL ? (
          <p>
            Email the Muhrak team at{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-ink underline">
              {SUPPORT_EMAIL}
            </a>
            . Muhrak is based in the Sultanate of Oman.
          </p>
        ) : (
          <p>The Muhrak team is based in the Sultanate of Oman. The fastest way to reach us about an order is from the order itself.</p>
        )
      }
      sections={sections}
    />
  );
}
