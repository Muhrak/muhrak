import type { Metadata } from "next";
import Link from "next/link";
import { EmailUs, LegalPage, type LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Privacy policy · Muhrak",
  description: "What personal data Muhrak collects, why, who it is shared with and your rights.",
};

const sections: LegalSection[] = [
  {
    id: "who",
    title: "Who we are",
    body: (
      <p>
        Muhrak operates this spare parts marketplace and is responsible for the personal data described here. Muhrak is based in the Sultanate of
        Oman and handles personal data under Oman&apos;s Personal Data Protection Law (Royal Decree 6/2022) and its regulations.
      </p>
    ),
  },
  {
    id: "what",
    title: "What we collect",
    body: (
      <ul>
        <li>
          <strong>Account:</strong> your name, email address and password (stored only as a secure hash, never in readable form), and whether you are
          a buyer or a seller.
        </li>
        <li>
          <strong>Sellers:</strong> company name, country, city, phone, website, description, brands, logo, VAT status, and the verification documents
          you upload (such as commercial registration, VAT certificate, owner ID and bank proof).
        </li>
        <li>
          <strong>Requests and orders:</strong> parts you ask about, photos you upload, quotations, orders and their history, and the delivery details
          you give (recipient name, phone, address, notes).
        </li>
        <li>
          <strong>Messages:</strong> chat messages and photos between buyers and sellers.
        </li>
        <li>
          <strong>Security and technical data:</strong> sign-in times, the IP address of sign-in attempts and admin actions, and error logs. We do not
          use advertising trackers.
        </li>
      </ul>
    ),
  },
  {
    id: "why",
    title: "Why we use it",
    body: (
      <>
        <ul>
          <li>To run the marketplace: create your account, show products, send quote requests, run chat, record orders and send you emails about them.</li>
          <li>To check sellers before they can sell, and to keep buyers and sellers safe (fraud checks, suspending accounts that break the rules).</li>
          <li>To identify parts from your photos with Muhrak AI, when you choose to use it.</li>
          <li>To keep the service secure and working: limits against abuse, security logs, fixing errors.</li>
          <li>To meet legal duties, and to handle disputes and problem reports.</li>
        </ul>
        <p>We use your data because you asked for the service (your account and orders), because the law requires it, or with your consent.</p>
      </>
    ),
  },
  {
    id: "seen",
    title: "Who sees your data on Muhrak",
    body: (
      <ul>
        <li>
          A seller sees a buyer&apos;s name and request. The delivery address and phone are shown to the seller only after the seller confirms the order.
        </li>
        <li>A seller&apos;s company name, place, description, brands and products are public on the store page once verified. Their email and documents are not.</li>
        <li>Muhrak admins see what they need to verify sellers, handle problem reports and keep the service safe. Their actions are recorded.</li>
      </ul>
    ),
  },
  {
    id: "providers",
    title: "Services we use",
    body: (
      <>
        <p>We share data only with the companies that run parts of Muhrak for us, and only what each needs:</p>
        <ul>
          <li>Hosting and database (Railway, Vercel) and private file storage (Amazon Web Services).</li>
          <li>Email delivery (Resend) for verification codes and order emails.</li>
          <li>Chat (Stream) for messages between buyers and sellers.</li>
          <li>
            Part identification (Google Gemini): the photos and text of a Muhrak AI request are sent to Google to get the result. Under the paid
            service we use, Google does not use them to train its models.
          </li>
        </ul>
        <p>
          Some of these companies store data outside Oman (for example in the European Union or the United States). We use providers that protect data
          with security measures and contracts. We do not sell your personal data.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and your browser",
    body: (
      <p>
        We use one essential cookie per side (buyer, seller, admin) to keep you signed in securely; scripts on the page cannot read it. When you
        choose &quot;Continue with Google&quot;, a second essential cookie protects that sign-in step and expires within 10 minutes. Your browser also
        keeps a few small settings, such as who is signed in on that side and whether notifications are on. We do not use analytics, advertising or
        tracking cookies, so there is nothing to opt out of and no cookie banner. A store page that shows a map loads the map images from OpenStreetMap, which, like any website, sees your IP address; it sets no
        cookies. &quot;Open in Google Maps&quot; takes you to Google only when you click it.
      </p>
    ),
  },
  {
    id: "keep",
    title: "How long we keep it",
    body: (
      <ul>
        <li>Your account data, while your account is open.</li>
        <li>
          Orders, quotations and the history of what happened to them, and records of admin actions, for as long as Omani law requires business records
          to be kept, and to handle disputes. They are not deleted early, so that buyers, sellers and Muhrak can rely on them.
        </li>
        <li>Photos sent to Muhrak AI and old security logs, only as long as needed for their purpose.</li>
      </ul>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        We protect your data with encrypted connections, hashed passwords, short sign-in sessions you can end from any device, private file storage
        with short-lived links, and two-factor sign-in for admins. No system is perfectly secure; if a breach affects you, we will tell you and the
        authorities as the law requires.
      </p>
    ),
  },
  {
    id: "rights",
    title: "Your rights",
    body: (
      <>
        <p>
          You can ask to see the personal data we hold about you, to correct it, to delete it (except what the law or open orders require us to keep),
          or to get a copy. You can withdraw a consent you gave at any time. To make a request, <EmailUs subject="Privacy request" /> from the email
          address of your account.
        </p>
        <p>
          If you are not happy with our answer, you can complain to the authority responsible for personal data protection in Oman (the Ministry of
          Transport, Communications and Information Technology).
        </p>
      </>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: <p>Muhrak is for adults and businesses. We do not knowingly collect data from anyone under 18.</p>,
  },
  {
    id: "changes",
    title: "Changes",
    body: (
      <p>
        We may update this policy; the date at the top shows the latest version. If a change matters to you, we will tell you before it applies. See
        also our <Link href="/terms">Terms and conditions</Link>.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro={<p>This policy explains what personal data Muhrak collects when you use the site, why, who it is shared with, and your rights.</p>}
      sections={sections}
    />
  );
}
