"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AuthForm } from "@/components/AuthForm";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const { register, user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace("/workspace");
  }, [loading, user, router]);

  return (
    <AuthForm
      mode="register"
      onSubmit={async ({ email, password, name }) => {
        await register(email, password, name);
        router.replace("/workspace");
      }}
    />
  );
}
