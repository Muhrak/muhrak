import { permanentRedirect } from "next/navigation";

/** Old company sign-up link: buyers have one sign-up form now (developer decision, 8 Dec 2026). */
export default function CompanySignupPage() {
  permanentRedirect("/buyer/signup");
}
