"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { Spinner } from "@/components/ui/Spinner";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const { register, user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-ink-600">
        <Spinner />
        Checking session…
      </div>
    );
  }

  return (
    <AuthForm
      mode="register"
      onSubmit={async ({ email, password, name }) => {
        await register(email, password, name);
        router.replace("/dashboard");
      }}
    />
  );
}
