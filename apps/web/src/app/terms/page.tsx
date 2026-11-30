import type { Metadata } from "next";
import Link from "next/link";
import { EmailUs, LegalPage, type LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Terms and conditions · Muhrak",
  description: "The rules for using Muhrak, the spare parts marketplace for buyers and sellers in the GCC.",
};

const sections: LegalSection[] = [
  {
    id: "about",
    title: "About Muhrak",
    body: (
      <>
        <p>
          Muhrak is an online marketplace for spare parts for heavy equipment and vehicles in the GCC. It helps buyers find a part (by photo, part
          number or description), ask sellers for a price, agree a quotation in chat and place an order. These terms are a binding agreement between you
          and Muhrak, the operator of this website. Muhrak is based in the Sultanate of Oman.
        </p>
        <p>
          <strong>Muhrak is not the seller.</strong> Each sale is a contract between the buyer and the seller. Muhrak provides the platform, checks
          sellers before they can sell, records orders and helps when something goes wrong, but does not own, inspect, store or deliver the parts.
        </p>
      </>
    ),
  },
  {
    id: "accounts",
    title: "Your account",
    body: (
      <>
        <ul>
          <li>You must be at least 18 years old and able to enter into a contract. If you use Muhrak for a company, you confirm you may act for it.</li>
          <li>Give true, current details and keep them up to date. You verify your email with a code before you can sign in.</li>
          <li>
            Buyer and seller accounts are separate. One email address belongs to one account, as a buyer or as a seller.
          </li>
          <li>
            Keep your password secret and do not share your account. Tell us at once if you think someone else used it, and change your password.
          </li>
          <li>You are responsible for what is done with your account.</li>
        </ul>
      </>
    ),
  },
  {
    id: "sellers",
    title: "Sellers",
    body: (
      <>
        <ul>
          <li>
            Before selling, a seller sends company documents (such as the commercial registration, VAT certificate if registered, owner ID and bank
            proof). Muhrak reviews them and may approve, ask for changes or refuse. Approval is not a guarantee of the seller&apos;s quality.
          </li>
          <li>Sellers list only genuine parts they have the right to sell, described honestly, with correct part numbers, condition and prices.</li>
          <li>A quotation is the seller&apos;s offer. Prices, shipping, VAT, delivery time and the seller&apos;s terms in it are what the buyer accepts.</li>
          <li>
            When a buyer places an order, the seller confirms or declines it within 48 hours. A confirmed order must be sent within the delivery time
            in the quotation.
          </li>
          <li>Sellers are responsible for their own taxes, licences, invoices and warranties, and for the law that applies to what they sell.</li>
        </ul>
      </>
    ),
  },
  {
    id: "orders",
    title: "Quotations, orders and payment",
    body: (
      <>
        <ul>
          <li>A buyer places an order by confirming a seller&apos;s quotation. Amounts are shown and recorded by Muhrak exactly as quoted.</li>
          <li>
            <strong>Payment is cash on delivery.</strong> The buyer pays the seller directly when the parts arrive. Muhrak does not take or hold the
            buyer&apos;s money at this time and is not a party to the payment.
          </li>
          <li>
            After delivery the buyer confirms receipt or reports a problem. If the buyer does neither, the order completes by itself 3 days after the
            seller marks it delivered.
          </li>
          <li>
            Cancellations, refused deliveries and problems follow our <Link href="/cancellation-policy">Cancellation and cash on delivery policy</Link>.
          </li>
          <li>Muhrak does not charge buyers or sellers a fee for orders at this time. If that changes, we will tell you before it applies.</li>
        </ul>
      </>
    ),
  },
  {
    id: "ai",
    title: "Muhrak AI",
    body: (
      <>
        <p>
          Muhrak AI suggests what a part is from your photos and fills in the request form for you. It can be wrong. Always check the part name,
          part number and fitment before you ask for a price or order, and confirm details with the seller in chat. Muhrak AI does not place orders
          or take any other action for you, and its suggestions are not advice or a guarantee.
        </p>
        <p>Muhrak AI has daily limits per user and may be switched off at any time; you can always fill in the request yourself.</p>
      </>
    ),
  },
  {
    id: "rules",
    title: "What you may not do",
    body: (
      <ul>
        <li>Sell or ask for counterfeit, stolen, unsafe or illegal parts, or parts you have no right to sell.</li>
        <li>Mislead others: false details, fake quotations or orders, or pretending to be someone else.</li>
        <li>Move a deal off Muhrak to avoid these terms, or use contact details from Muhrak to send spam.</li>
        <li>Harass, threaten or abuse anyone in chat or elsewhere.</li>
        <li>Upload anything harmful (such as malware) or content you have no right to share.</li>
        <li>Try to break, overload, scrape or get around the security or limits of Muhrak, or use another person&apos;s account.</li>
      </ul>
    ),
  },
  {
    id: "content",
    title: "Your content",
    body: (
      <p>
        You keep the rights to the photos, product details and messages you add. You allow Muhrak to store, show and process them to run the
        marketplace (for example to show a seller&apos;s products to buyers, or to identify a part from your photo). You confirm you have the right to
        share them.
      </p>
    ),
  },
  {
    id: "suspension",
    title: "Suspension and closing accounts",
    body: (
      <>
        <p>
          Muhrak may suspend an account, hide a seller&apos;s store or cancel an order when these terms are broken, to protect other users, or when the
          law requires it. When we suspend an account we tell you why by email. Orders already running may be cancelled by Muhrak, and both sides are
          told.
        </p>
        <p>
          You can ask us to close your account at any time (<EmailUs subject="Close my account" />
          ). Records of orders and our security records are kept as described in the <Link href="/privacy">Privacy policy</Link>.
        </p>
      </>
    ),
  },
  {
    id: "liability",
    title: "Responsibility and limits",
    body: (
      <>
        <p>
          Sellers are responsible for their parts, descriptions, prices and delivery; buyers for checking that a part fits their equipment and for
          paying on delivery. Muhrak is provided &quot;as is&quot;: we work to keep it available and secure, but cannot promise it will always be
          available or error free.
        </p>
        <p>
          To the extent the law allows, Muhrak is not responsible for losses that come from a sale between a buyer and a seller, from parts that do not
          fit or fail, or from indirect losses such as lost profit or downtime. Nothing in these terms limits rights you have under Omani consumer
          protection law that cannot be limited.
        </p>
      </>
    ),
  },
  {
    id: "disputes",
    title: "Problems between buyers and sellers",
    body: (
      <p>
        If something is wrong with an order, report a problem from the order page. Muhrak looks at what both sides say and may complete the order,
        cancel it, or let it carry on, and tells both sides its decision. Muhrak&apos;s decision on the platform does not stop either side from using
        their legal rights.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        We may update these terms. The date at the top shows the latest version. If a change matters to you, we will tell you by email or on the site
        before it applies. Using Muhrak after a change means you accept it.
      </p>
    ),
  },
  {
    id: "law",
    title: "Law and courts",
    body: (
      <p>
        These terms are governed by the laws of the Sultanate of Oman. Any dispute about them goes to the competent courts of Oman, without limiting
        rights you may have where you live.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        Questions about these terms? <EmailUs subject="Terms and conditions" />.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and conditions"
      intro={<p>Please read these terms before you use Muhrak. By creating an account or using the site, you agree to them.</p>}
      sections={sections}
    />
  );
}
