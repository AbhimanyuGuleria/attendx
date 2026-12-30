"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Logo } from "@/components/logo";
import { Alert, Button, Field, FullPageSpinner, Input } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useSceneCapabilities } from "@/lib/device-capability";
import { passwordPolicyError, requiredText } from "@/lib/validation";

const AuthGeofenceBackdrop = dynamic(
  () =>
    import("@/components/cinematic/auth-canvas").then(
      (mod) => mod.AuthGeofenceBackdrop,
    ),
  { ssr: false },
);

export default function RegisterPage() {
  const router = useRouter();
  const { status, signUp } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const show3D = useSceneCapabilities().canRender3D;

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const validation =
      requiredText(fullName, "Full name") ??
      requiredText(email, "Email") ??
      requiredText(rollNumber, "Roll number") ??
      passwordPolicyError(password) ??
      (password !== confirmPassword ? "Passwords do not match." : null);

    if (validation) {
      setError(validation);
      return;
    }

    setBusy(true);
    try {
      await signUp({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        roll_number: rollNumber.trim(),
        department: department.trim() || null,
        phone: phone.trim() || null,
      });
      router.replace("/dashboard");
    } catch (registerError) {
      setError(errorMessage(registerError));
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
      <div className="relative z-10 w-full max-w-2xl">
        <Link
          href="/"
          className="mx-auto flex w-fit items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
        >
          <Logo />
          <span className="text-lg font-semibold tracking-tight">AttendX</span>
        </Link>

        <div className="mt-8 rounded-3xl border border-white/12 bg-[#071511]/72 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight">
            Create a student account
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Self-registration is limited to students. Faculty and administrator accounts
            are created by an administrator.
          </p>

          {error ? (
            <Alert tone="error" className="mt-5">
              {error}
            </Alert>
          ) : null}

          <form className="mt-6 space-y-4" onSubmit={onSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="full_name">
                <Input
                  id="full_name"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Asha Sharma"
                />
              </Field>
              <Field label="Roll number" htmlFor="roll_number">
                <Input
                  id="roll_number"
                  required
                  value={rollNumber}
                  onChange={(event) => setRollNumber(event.target.value)}
                  placeholder="CS22-041"
                />
              </Field>
            </div>

            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="asha@university.edu"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Department" htmlFor="department" hint="Optional">
                <Input
                  id="department"
                  value={department}
                  onChange={(event) => setDepartment(event.target.value)}
                  placeholder="Computer Science"
                />
              </Field>
              <Field label="Phone" htmlFor="phone" hint="Optional">
                <Input
                  id="phone"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="+91-9000000000"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Password"
                htmlFor="password"
                hint="12–128 characters, with at least one letter and one number."
              >
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <Field label="Confirm password" htmlFor="confirm_password">
                <Input
                  id="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </Field>
            </div>

            <Button type="submit" loading={busy} className="w-full">
              Create account
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            Already registered?{" "}
            <Link
              href="/login"
              className="font-medium text-emerald-300 hover:text-emerald-200"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
