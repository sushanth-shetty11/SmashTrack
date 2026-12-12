"use client";

import { ArrowLeft, ArrowRight, Eye, EyeOff, FileSpreadsheet, KeyRound, Mail, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import SessionSummaryView from "@/components/session-summary-view";
import { Brand } from "@/components/ui-primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";
import type { SessionSummaryLookup } from "@/lib/workspace-types";

type AuthMode = "signin" | "signup" | "summary";

export default function AuthScreen({
  supabaseConfig,
  onAuthenticated,
}: {
  supabaseConfig: SupabaseConfig | null;
  onAuthenticated: () => Promise<{ ok: boolean; authenticated: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(() => {
    if (typeof window === "undefined") return "signin";
    const params = new URLSearchParams(window.location.search);
    return params.get("summary") ? "summary" : "signin";
  });
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [summaryCode, setSummaryCode] = useState(() => {
    if (typeof window === "undefined") return "";
    return (new URLSearchParams(window.location.search).get("summary") ?? "").trim().toUpperCase();
  });
  const [loadedSummary, setLoadedSummary] = useState<SessionSummaryLookup | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [error, setError] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("auth_error") ?? "";
  });
  const [notice, setNotice] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("auth_notice") ?? "";
  });
  const submittingRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialSummary = params.get("summary")?.trim().toUpperCase() ?? "";
    if (params.has("auth_error") || params.has("auth_notice")) {
      params.delete("auth_error");
      params.delete("auth_notice");
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState({}, "", nextUrl);
    }
    if (initialSummary.length >= 4) {
      void fetchSummaryByCode(initialSummary);
    }
  }, []);

  function switchMode(nextMode: AuthMode) {
    if (busy || resending) return;
    setMode(nextMode);
    setError("");
    setNotice("");
    setNeedsConfirmation(false);
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (nextMode !== "summary") {
      setLoadedSummary(null);
    }
  }

  async function fetchSummaryByCode(rawCode: string) {
    const normalized = rawCode.trim().toUpperCase();
    if (normalized.length < 4) {
      setError("Enter a valid session summary code (at least 4 characters).");
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/session-summary?code=${encodeURIComponent(normalized)}`, {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        summary?: SessionSummaryLookup;
        error?: string;
      };
      if (!response.ok || !payload.summary) {
        setError(payload.error ?? "No session found with that summary code.");
        return;
      }
      setLoadedSummary(payload.summary);
    } catch {
      setError("Could not load session summary. Check your connection and try again.");
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function handleResendConfirmation() {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || resending) return;
    setResending(true);
    setError("");
    setNotice("");
    try {
      const supabase = createSupabaseBrowserClient(supabaseConfig);
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: trimmedEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (resendError) {
        setError(resendError.message);
      } else {
        setNeedsConfirmation(false);
        setNotice("Confirmation link sent! Open the link in your inbox, then sign in here.");
      }
    } catch {
      setError("Could not resend the confirmation email. Try again in a moment.");
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || busy) return;
    setError("");
    setNotice("");
    setNeedsConfirmation(false);

    if (mode === "summary") {
      await fetchSummaryByCode(summaryCode);
      return;
    }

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
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          const lowered = signInError.message.toLowerCase();
          if (lowered.includes("not confirmed")) {
            setNeedsConfirmation(true);
            setError("Your email address is not confirmed yet. Open the confirmation link in your email or resend it below.");
          } else if (lowered.includes("invalid login")) {
            setError("Incorrect email or password. Please check your credentials and try again.");
          } else {
            setError(signInError.message);
          }
          return;
        }
        if (!data.session) {
          setError("Sign in succeeded, but no session cookie was created. Check browser cookies and try again.");
          return;
        }
        const refreshed = await onAuthenticated();
        if (!refreshed.ok) {
          setError(refreshed.error ?? "Signed in, but could not load your dashboard. Please refresh.");
          return;
        }
        if (!refreshed.authenticated) {
          router.refresh();
          const retry = await onAuthenticated();
          if (!retry.authenticated) {
            setError("Signed in, but session cookies could not be verified. Allow site cookies and try again.");
          }
        }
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
          const refreshed = await onAuthenticated();
          if (!refreshed.ok) {
            setError(refreshed.error ?? "Account created, but could not open your dashboard. Please refresh.");
            return;
          }
          if (!refreshed.authenticated) {
            router.refresh();
            await onAuthenticated();
          }
        } else {
          setNotice("Account created! Check your email for the confirmation link, then sign in.");
          setPassword("");
          setConfirmPassword("");
          setMode("signin");
        }
      }
    } catch {
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      setError(
        offline
          ? "No internet connection. Reconnect and try again."
          : "Could not reach the authentication server or database. Make sure the backend is running and try again.",
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  if (mode === "summary" && loadedSummary) {
    return (
      <div className="auth-shell auth-summary-shell">
        <div className="auth-summary-container">
          <div className="auth-summary-topbar">
            <Brand onClick={() => switchMode("signin")} />
            <div className="auth-summary-actions">
              <button
                className="button button-secondary"
                onClick={() => setLoadedSummary(null)}
                type="button"
              >
                <FileSpreadsheet size={15} />Another code
              </button>
              <button
                className="button button-primary"
                onClick={() => switchMode("signin")}
                type="button"
              >
                <ArrowLeft size={15} />Sign in
              </button>
            </div>
          </div>

          <SessionSummaryView
            matches={loadedSummary.matches}
            players={loadedSummary.players}
            session={loadedSummary.session}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <div className="auth-card scorebook-card">
        <Brand onClick={() => switchMode("signin")} />
        <div className="auth-header">
          <p className="eyebrow">COURTSIDE SCOREBOOK</p>
          <h1>
            {mode === "signin"
              ? "SIGN IN TO SMASHTRACK"
              : mode === "signup"
                ? "CREATE YOUR ACCOUNT"
                : "VIEW SESSION SUMMARY"}
          </h1>
          <p>
            {mode === "signin"
              ? "Open your sessions, doubles teams, matches, and balances directly."
              : mode === "signup"
                ? "Set up your account to go straight to your badminton dashboard."
                : "Enter a session summary code shared by the organizer — no sign in needed."}
          </p>
        </div>

        <div className="auth-tabs auth-tabs-three" role="tablist" aria-label="Authentication mode">
          <button
            aria-selected={mode === "signin"}
            className={mode === "signin" ? "active" : ""}
            disabled={busy || resending}
            onClick={() => switchMode("signin")}
            role="tab"
            type="button"
          >
            <KeyRound size={14} />Sign in
          </button>
          <button
            aria-selected={mode === "signup"}
            className={mode === "signup" ? "active" : ""}
            disabled={busy || resending}
            onClick={() => switchMode("signup")}
            role="tab"
            type="button"
          >
            <UserPlus size={14} />Sign up
          </button>
          <button
            aria-selected={mode === "summary"}
            className={mode === "summary" ? "active" : ""}
            disabled={busy || resending}
            onClick={() => switchMode("summary")}
            role="tab"
            type="button"
          >
            <FileSpreadsheet size={14} />View summary
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit}>
          {mode === "summary" ? (
            <div className="field">
              <label htmlFor="auth-summary-code">Session summary code</label>
              <input
                autoCapitalize="characters"
                autoComplete="off"
                autoFocus
                className="summary-code-input"
                disabled={busy}
                id="auth-summary-code"
                maxLength={16}
                onChange={(event) => setSummaryCode(event.target.value.toUpperCase())}
                placeholder="e.g. K7M9P2XQ"
                required
                type="text"
                value={summaryCode}
              />
              <span className="field-hint">Ask the organizer for the 8-character code shown on their session summary.</span>
            </div>
          ) : (
            <>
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
            </>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}
          {needsConfirmation && mode === "signin" && (
            <button
              className="button button-secondary auth-resend-button"
              disabled={resending}
              onClick={() => void handleResendConfirmation()}
              type="button"
            >
              <Mail size={14} />{resending ? "Sending confirmation…" : "Resend confirmation email"}
            </button>
          )}
          {notice && (
            <p className="match-success auth-notice" role="status">
              <Mail size={15} />
              <span>{notice}</span>
            </p>
          )}

          <button className="button button-primary auth-submit" disabled={busy || resending} type="submit">
            {busy
              ? mode === "signin"
                ? "Signing in…"
                : mode === "signup"
                  ? "Creating account…"
                  : "Loading summary…"
              : mode === "signin"
                ? "Sign in"
                : mode === "signup"
                  ? "Sign up"
                  : "View summary"}
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
