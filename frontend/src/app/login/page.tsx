"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";

import { Logo } from "@/components/logo";
import { Alert, Button, Field, FullPageSpinner, Input } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useSceneCapabilities } from "@/lib/device-capability";

const AuthGeofenceBackdrop = dynamic(
  () =>
    import("@/components/cinematic/auth-canvas").then(
      (mod) => mod.AuthGeofenceBackdrop,
    ),
  { ssr: false },
);

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, signIn } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const show3D = useSceneCapabilities().canRender3D;

  const notice =
    searchParams.get("changed") === "1"
      ? "Password changed. Sign in again with your new password."
      : searchParams.get("reset") === "1"
        ? "Use the temporary password from your administrator, then change it from Account."
        : null;

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      router.replace("/dashboard");
    } catch (loginError) {
      setError(errorMessage(loginError));
    } finally {
      setBusy(false);
    }
  }

  if (status === "authenticated") {
    return <FullPageSpinner label="Opening your dashboard…" />;
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#06100d] px-4 py-10 text-slate-100">
      {show3D ? <AuthGeofenceBackdrop /> : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 left-1/2 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl"
      />
      <div className="relative z-10 w-full max-w-md">
        <Link
          href="/"
          className="mx-auto flex w-fit items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
        >
          <Logo />
          <span className="text-lg font-semibold tracking-tight">AttendX</span>
        </Link>

        <div className="mt-8 rounded-3xl border border-white/12 bg-[#071511]/72 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Faculty and administrators manage classes and sessions here. Students can
            review sessions; GPS check-in runs in the Android app.
          </p>

          {notice ? (
            <Alert tone="success" className="mt-5">
              {notice}
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="error" className="mt-5">
              {error}
            </Alert>
          ) : null}

          <form className="mt-6 space-y-4" onSubmit={onSubmit}>
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@university.edu"
              />
            </Field>

            <Field label="Password" htmlFor="password">
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  className="pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute inset-y-0 right-2 my-auto h-8 rounded-full px-2 text-xs font-medium text-slate-400 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-300"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </Field>

            <Button type="submit" loading={busy} className="w-full">
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            New student?{" "}
            <Link
              href="/register"
              className="font-medium text-emerald-300 hover:text-emerald-200"
            >
              Create an account
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs leading-5 text-slate-500">
          AttendX is risk-based. GPS evidence and client mock-location signals can be
          spoofed; records remain auditable but are not proof of physical presence.
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<FullPageSpinner label="Loading sign in…" />}>
      <LoginForm />
    </Suspense>
  );
}
