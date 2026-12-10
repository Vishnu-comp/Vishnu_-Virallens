"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Backdrop } from "./Backdrop";
import { Wordmark } from "./Wordmark";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "signup") await api.signup(email, password);
      else await api.login(email, password);
      router.push("/workspace");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative flex min-h-screen flex-col">
      <Backdrop />
      <header className="relative z-10 flex items-center justify-between px-8 py-7">
        <Wordmark />
        <Link href={mode === "login" ? "/signup" : "/login"} className="pill-ghost">
          {mode === "login" ? "Create account" : "Sign in"}
        </Link>
      </header>

      <div className="relative z-10 flex flex-1 items-center justify-center px-6 pb-24">
        <div className="card w-full max-w-[420px] p-8 animate-rise">
          <p className="eyebrow">{mode === "login" ? "Welcome back" : "Create your workspace"}</p>
          <h1 className="display mt-3 text-[34px] font-bold uppercase">
            {mode === "login" ? "Sign in" : "Sign up"}
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Your documents stay in your own workspace. Nothing is shared between accounts.
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="email" className="eyebrow">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="field mt-2"
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label htmlFor="password" className="eyebrow">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="field mt-2"
                placeholder="At least 8 characters"
              />
            </div>

            {error ? (
              <p className="rounded-lg border border-[#fb6443]/40 bg-[#fb6443]/10 px-3 py-2 text-[12px] text-[#ffd9cf]">
                {error}
              </p>
            ) : null}

            <button type="submit" disabled={busy} className="pill w-full">
              {busy ? "Working" : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
