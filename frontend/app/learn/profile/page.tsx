import { redirect } from "next/navigation";

/** Historical link (R-19): settings and account management were consolidated in /learn/conta. */
export default function LegacyStudentProfile() {
  redirect("/learn/conta");
}
