import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const validOtpTypes: EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const otpTypeParam = requestUrl.searchParams.get("type");
  const errorDescription = requestUrl.searchParams.get("error_description");

  if (errorDescription) {
    const redirectUrl = new URL("/", requestUrl.origin);
    redirectUrl.searchParams.set("auth_error", errorDescription);
    return NextResponse.redirect(redirectUrl);
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();

    if (tokenHash && otpTypeParam && validOtpTypes.includes(otpTypeParam as EmailOtpType)) {
      const { error } = await supabase.auth.verifyOtp({
        type: otpTypeParam as EmailOtpType,
        token_hash: tokenHash,
      });
      if (error) {
        const redirectUrl = new URL("/", requestUrl.origin);
        redirectUrl.searchParams.set("auth_error", error.message);
        return NextResponse.redirect(redirectUrl);
      }
      return NextResponse.redirect(new URL("/", requestUrl.origin));
    }

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const redirectUrl = new URL("/", requestUrl.origin);
        const message = error.message.toLowerCase();
        if (message.includes("code verifier")) {
          // Confirmation often completes in a different browser/webview where the PKCE cookie is absent.
          redirectUrl.searchParams.set(
            "auth_notice",
            "Email confirmed! Sign in below with your email and password.",
          );
        } else {
          redirectUrl.searchParams.set("auth_error", error.message);
        }
        return NextResponse.redirect(redirectUrl);
      }
    }
  }

  return NextResponse.redirect(new URL("/", requestUrl.origin));
}
