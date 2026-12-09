"use client";

import { ArrowRight, Eye, EyeOff, KeyRound, Mail, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("auth_error") ?? "";
  });
  const [notice, setNotice] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("auth_error")) {
      params.delete("auth_error");
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  function switchMode(nextMode: "signin" | "signup") {
    if (busy) return;
    setMode(nextMode);
    setError("");
    setNotice("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || busy) return;
    setError("");
    setNotice("");

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();

    if (mode === "signup" && trimmedName.length < 2) {
      setError("Enter your name (at least 2 characters).");
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient(supabaseConfig);
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError(
            signInError.message.toLowerCase().includes("invalid login")
              ? "Incorrect email or password. Please check your credentials and try again."
              : signInError.message,
          );
          return;
        }
        await onAuthenticated();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: { full_name: trimmedName },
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
          setNotice("Account created! Check your email for the confirmation link, then sign in.");
          setPassword("");
          setConfirmPassword("");
          setMode("signin");
        }
      }
    } catch {
      setError("Could not reach the authentication service. Please check your connection and try again.");
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card scorebook-card">
        <Brand onClick={() => undefined} />
        <div className="auth-header">
          <p className="eyebrow">COURTSIDE SCOREBOOK</p>
          <h1>{mode === "signin" ? "SIGN IN TO SMASHTRACK" : "CREATE YOUR ACCOUNT"}</h1>
          <p>
            {mode === "signin"
              ? "Open your badminton group’s sessions, doubles teams, and balances."
              : "Set up an account to create a badminton group or join one with an invite code."}
          </p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            aria-selected={mode === "signin"}
            className={mode === "signin" ? "active" : ""}
            disabled={busy}
            onClick={() => switchMode("signin")}
            role="tab"
            type="button"
          >
            <KeyRound size={15} />Sign in
          </button>
          <button
            aria-selected={mode === "signup"}
            className={mode === "signup" ? "active" : ""}
            disabled={busy}
            onClick={() => switchMode("signup")}
            role="tab"
            type="button"
          >
            <UserPlus size={15} />Create account
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit}>
          {mode === "signup" && (
            <div className="field">
              <label htmlFor="auth-name">Your name</label>
              <input
                autoComplete="name"
                autoFocus
                disabled={busy}
                id="auth-name"
                maxLength={40}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="e.g. Sushanth"
                required
                type="text"
                value={fullName}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              autoComplete="email"
              autoFocus={mode === "signin"}
              disabled={busy}
              id="auth-email"
              inputMode="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <div className="password-input-wrap">
              <input
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                disabled={busy}
                id="auth-password"
                minLength={6}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                required
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <button
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="password-toggle"
                onClick={() => setShowPassword((current) => !current)}
                type="button"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {mode === "signup" && (
            <div className="field">
              <label htmlFor="auth-confirm-password">Confirm password</label>
              <div className="password-input-wrap">
                <input
                  autoComplete="new-password"
                  disabled={busy}
                  id="auth-confirm-password"
                  minLength={6}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your password"
                  required
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                />
                <button
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  className="password-toggle"
                  onClick={() => setShowConfirmPassword((current) => !current)}
                  type="button"
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {confirmPassword.length > 0 && password !== confirmPassword && (
                <span className="field-error-hint">Passwords must match.</span>
              )}
            </div>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && (
            <p className="match-success auth-notice" role="status">
              <Mail size={15} />
              <span>{notice}</span>
            </p>
          )}

          <button className="button button-primary auth-submit" disabled={busy} type="submit">
            {busy ? (mode === "signin" ? "Signing in…" : "Creating account…") : mode === "signin" ? "Sign in" : "Create account"}
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
