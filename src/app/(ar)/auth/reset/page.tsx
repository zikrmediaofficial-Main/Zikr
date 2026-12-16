import type { Metadata } from "next";
import { ResetPasswordPage } from "@/features/auth/components/reset-password-page";

export const metadata: Metadata = {
  title: "تعيين كلمة مرور جديدة | ذِكر",
  description: "اختر كلمة مرور جديدة لحسابك في منصة ذِكر.",
};

export default function Page() {
  return <ResetPasswordPage />;
}
