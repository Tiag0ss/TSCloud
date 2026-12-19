import { Suspense } from "react";
import { ResetPasswordShell } from "@/app/reset-password/_components/ResetPasswordForm";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordShell />
    </Suspense>
  );
}
