"use client";

import { ArrowRight, KeyRound, Mail, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Brand } from "@/components/ui-primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";

export default function AuthScreen({
  supabaseConfig,
  onAuthenticated,
}: {
  supabaseConfig: SupabaseConfig | null;
  onAuthenticated: () => Promise<void>;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || password.length < 6) {
      setError("Enter a valid email address and a password of at least 6 characters.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient(supabaseConfig);
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        await onAuthenticated();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        if (data.session) {
          await onAuthenticated();
        } else {
          setNotice("Account created. Check your email to confirm your address, then sign in.");
          setMode("signin");
        }
      }
    } catch {
      setError("Could not reach the authentication service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <Brand onClick={() => undefined} />
        <div className="auth-header">
          <p className="eyebrow">SHARED GROUP LEDGER</p>
          <h1>{mode === "signin" ? "Sign in to SmashTrack" : "Create your account"}</h1>
          <p>
            {mode === "signin"
              ? "Sign in to sync your badminton roster, sessions, and balances across devices."
              : "Create an account to start a badminton group or join one with an invite code."}
          </p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            aria-selected={mode === "signin"}
            className={mode === "signin" ? "active" : ""}
            onClick={() => {
              setMode("signin");
              setError("");
            }}
            role="tab"
            type="button"
          >
            <KeyRound size={14} />Sign in
          </button>
          <button
            aria-selected={mode === "signup"}
            className={mode === "signup" ? "active" : ""}
            onClick={() => {
              setMode("signup");
              setError("");
            }}
            role="tab"
            type="button"
          >
            <UserPlus size={14} />Create account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              autoComplete="email"
              autoFocus
              id="auth-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              id="auth-password"
              minLength={6}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
              required
              type="password"
              value={password}
            />
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && (
            <p className="match-success auth-notice" role="status">
              <Mail size={14} />
              <span>{notice}</span>
            </p>
          )}

          <button className="button button-primary auth-submit" disabled={busy} type="submit">
            {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
            <ArrowRight size={15} />
          </button>
        </form>
      </div>
    </div>
  );
}
