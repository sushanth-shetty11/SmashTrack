"use client";

import { AlertCircle, ArrowLeft, ArrowRight, Check, Eye, EyeOff, FileSpreadsheet, KeyRound, LoaderCircle, Mail, UserPlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import SessionSummaryView from "@/components/session-summary-view";
import { Brand } from "@/components/ui-primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";
import type { SessionSummaryLookup } from "@/lib/workspace-types";

type AuthMode = "signin" | "signup" | "summary";
type FieldName = "name" | "email" | "password" | "confirm" | "code";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 0–4: length, mixed case, a digit, a symbol or long. Only a hint; the real rule is six characters. */
function passwordStrength(value: string): number {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 6) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score += 1;
  return score;
}
const STRENGTH_LABELS = ["", "Weak", "Okay", "Good", "Strong"];

function FieldError({ children }: { children: ReactNode }) {
  return (
    <motion.span
      animate={{ opacity: 1, height: "auto", y: 0 }}
      className="field-error-hint"
      exit={{ opacity: 0, height: 0, y: -4 }}
      initial={{ opacity: 0, height: 0, y: -4 }}
      role="alert"
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      <AlertCircle aria-hidden="true" size={13} />{children}
    </motion.span>
  );
}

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
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [shakeKey, setShakeKey] = useState(0);

  const fieldErrors: Partial<Record<FieldName, string>> = {};
  if (mode === "summary") {
    if (summaryCode.trim().length < 4) fieldErrors.code = "Codes are at least 4 characters.";
  } else {
    if (mode === "signup" && fullName.trim().length < 2) fieldErrors.name = "Enter your name (2+ characters).";
    if (!EMAIL_PATTERN.test(email.trim())) {
      fieldErrors.email = email.trim() ? "That doesn't look like an email address." : "Enter your email address.";
    }
    if (password.length < 6) {
      fieldErrors.password = password ? `${6 - password.length} more character${6 - password.length === 1 ? "" : "s"} needed.` : "Enter a password (6+ characters).";
    }
    if (mode === "signup" && password !== confirmPassword) {
      fieldErrors.confirm = confirmPassword ? "Passwords must match." : "Re-enter your password.";
    }
  }
  const shown = (name: FieldName) => (touched[name] ? fieldErrors[name] : undefined);
  const markTouched = (name: FieldName) => setTouched((current) => (current[name] ? current : { ...current, [name]: true }));
  const strength = passwordStrength(password);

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
    setTouched({});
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

    const firstInvalid = (["name", "email", "password", "confirm", "code"] as FieldName[]).find((name) => fieldErrors[name]);
    if (firstInvalid) {
      setTouched({ name: true, email: true, password: true, confirm: true, code: true });
      setShakeKey((key) => key + 1);
      const ids: Record<FieldName, string> = {
        name: "auth-name",
        email: "auth-email",
        password: "auth-password",
        confirm: "auth-confirm-password",
        code: "auth-summary-code",
      };
      document.getElementById(ids[firstInvalid])?.focus();
      return;
    }

    if (mode === "summary") {
      await fetchSummaryByCode(summaryCode);
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();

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

  const tabs: { mode: AuthMode; label: string; icon: ReactNode }[] = [
    { mode: "signin", label: "Sign in", icon: <KeyRound size={14} /> },
    { mode: "signup", label: "Sign up", icon: <UserPlus size={14} /> },
    { mode: "summary", label: "View summary", icon: <FileSpreadsheet size={14} /> },
  ];
  const ease = [0.22, 1, 0.36, 1] as const;

  return (
    <div className="auth-shell">
      <motion.div
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="auth-card scorebook-card"
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        transition={{ duration: 0.45, ease }}
      >
        <Brand onClick={() => switchMode("signin")} />
        <div className="auth-header">
          <p className="eyebrow">COURTSIDE SCOREBOOK</p>
          <AnimatePresence initial={false} mode="wait">
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              initial={{ opacity: 0, y: 8 }}
              key={mode}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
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
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="auth-tabs auth-tabs-three" role="tablist" aria-label="Authentication mode">
          {tabs.map((tab) => (
            <button
              aria-selected={mode === tab.mode}
              className={mode === tab.mode ? "active" : ""}
              disabled={busy || resending}
              key={tab.mode}
              onClick={() => switchMode(tab.mode)}
              role="tab"
              type="button"
            >
              {mode === tab.mode && (
                <motion.span
                  className="auth-tab-pill"
                  layoutId="auth-tab-pill"
                  transition={{ damping: 32, stiffness: 420, type: "spring" }}
                />
              )}
              <span className="auth-tab-label">{tab.icon}{tab.label}</span>
            </button>
          ))}
        </div>

        <form noValidate onSubmit={handleSubmit}>
          <motion.div
            animate={shakeKey ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
            className="auth-fields"
            key={`shake-${shakeKey}`}
            transition={{ duration: 0.38 }}
          >
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                animate={{ opacity: 1, x: 0 }}
                className="auth-fields-inner"
                exit={{ opacity: 0, x: -14 }}
                initial={{ opacity: 0, x: 14 }}
                key={mode}
                transition={{ duration: 0.22, ease }}
              >
                {mode === "summary" ? (
                  <div className={`field${shown("code") ? " has-error" : ""}`}>
                    <label htmlFor="auth-summary-code">Session summary code</label>
                    <input
                      aria-invalid={Boolean(shown("code"))}
                      autoCapitalize="characters"
                      autoComplete="off"
                      autoFocus
                      className="summary-code-input"
                      disabled={busy}
                      id="auth-summary-code"
                      maxLength={16}
                      onBlur={() => markTouched("code")}
                      onChange={(event) => setSummaryCode(event.target.value.toUpperCase())}
                      placeholder="e.g. K7M9P2XQ"
                      required
                      type="text"
                      value={summaryCode}
                    />
                    <AnimatePresence initial={false}>
                      {shown("code") ? <FieldError>{shown("code")}</FieldError> : null}
                    </AnimatePresence>
                    <span className="field-hint">Ask the organizer for the 8-character code shown on their session summary.</span>
                  </div>
                ) : (
                  <>
                    {mode === "signup" && (
                      <div className={`field${shown("name") ? " has-error" : ""}`}>
                        <label htmlFor="auth-name">Your name</label>
                        <input
                          aria-invalid={Boolean(shown("name"))}
                          autoComplete="name"
                          autoFocus
                          disabled={busy}
                          id="auth-name"
                          maxLength={40}
                          onBlur={() => markTouched("name")}
                          onChange={(event) => setFullName(event.target.value)}
                          placeholder="e.g. Sushanth"
                          required
                          type="text"
                          value={fullName}
                        />
                        <AnimatePresence initial={false}>
                          {shown("name") ? <FieldError>{shown("name")}</FieldError> : null}
                        </AnimatePresence>
                      </div>
                    )}

                    <div className={`field${shown("email") ? " has-error" : ""}${!fieldErrors.email && touched.email ? " is-valid" : ""}`}>
                      <label htmlFor="auth-email">Email</label>
                      <div className="password-input-wrap">
                        <input
                          aria-invalid={Boolean(shown("email"))}
                          autoComplete="email"
                          autoFocus={mode === "signin"}
                          disabled={busy}
                          id="auth-email"
                          inputMode="email"
                          onBlur={() => markTouched("email")}
                          onChange={(event) => setEmail(event.target.value)}
                          placeholder="you@example.com"
                          required
                          type="email"
                          value={email}
                        />
                        <AnimatePresence initial={false}>
                          {!fieldErrors.email && touched.email && (
                            <motion.span
                              animate={{ opacity: 1, scale: 1 }}
                              aria-hidden="true"
                              className="field-valid-icon"
                              exit={{ opacity: 0, scale: 0.5 }}
                              initial={{ opacity: 0, scale: 0.5 }}
                            >
                              <Check size={16} />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </div>
                      <AnimatePresence initial={false}>
                        {shown("email") ? <FieldError>{shown("email")}</FieldError> : null}
                      </AnimatePresence>
                    </div>

                    <div className={`field${shown("password") ? " has-error" : ""}`}>
                      <label htmlFor="auth-password">Password</label>
                      <div className="password-input-wrap">
                        <input
                          aria-invalid={Boolean(shown("password"))}
                          autoComplete={mode === "signin" ? "current-password" : "new-password"}
                          disabled={busy}
                          id="auth-password"
                          minLength={6}
                          onBlur={() => markTouched("password")}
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
                      <AnimatePresence initial={false}>
                        {shown("password") ? <FieldError>{shown("password")}</FieldError> : null}
                      </AnimatePresence>
                      {mode === "signup" && password.length > 0 && (
                        <div aria-live="polite" className={`pw-strength is-${strength}`}>
                          <span className="pw-bars" aria-hidden="true">
                            {[1, 2, 3, 4].map((level) => (
                              <i className={strength >= level ? "on" : ""} key={level} />
                            ))}
                          </span>
                          <small>{STRENGTH_LABELS[strength]}</small>
                        </div>
                      )}
                    </div>

                    {mode === "signup" && (
                      <div className={`field${shown("confirm") ? " has-error" : ""}`}>
                        <label htmlFor="auth-confirm-password">Confirm password</label>
                        <div className="password-input-wrap">
                          <input
                            aria-invalid={Boolean(shown("confirm"))}
                            autoComplete="new-password"
                            disabled={busy}
                            id="auth-confirm-password"
                            minLength={6}
                            onBlur={() => markTouched("confirm")}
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
                        <AnimatePresence initial={false}>
                          {(confirmPassword.length > 0 || touched.confirm) && fieldErrors.confirm
                            ? <FieldError>{fieldErrors.confirm}</FieldError>
                            : null}
                        </AnimatePresence>
                      </div>
                    )}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>

          <AnimatePresence initial={false}>
            {error && (
              <motion.p
                animate={{ opacity: 1, height: "auto" }}
                className="form-error"
                exit={{ opacity: 0, height: 0 }}
                initial={{ opacity: 0, height: 0 }}
                key="error"
                role="alert"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>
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
          <AnimatePresence initial={false}>
            {notice && (
              <motion.p
                animate={{ opacity: 1, height: "auto" }}
                className="match-success auth-notice"
                exit={{ opacity: 0, height: 0 }}
                initial={{ opacity: 0, height: 0 }}
                key="notice"
                role="status"
              >
                <Mail size={15} />
                <span>{notice}</span>
              </motion.p>
            )}
          </AnimatePresence>

          <motion.button
            className="button button-primary auth-submit"
            disabled={busy || resending}
            type="submit"
            whileTap={{ scale: 0.98 }}
          >
            {busy ? <LoaderCircle aria-hidden="true" className="auth-spinner" size={16} /> : null}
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
            {!busy && <ArrowRight size={16} />}
          </motion.button>
        </form>
      </motion.div>
    </div>
  );
}
