import type { Metadata } from "next";
import ForgotPasswordClient from "./ForgotPasswordClient";

export const metadata: Metadata = { title: "Forgot password — TapGenie" };

export default function ForgotPasswordPage() {
  return <ForgotPasswordClient />;
}
