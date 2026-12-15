import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0?target=deno";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  Deno.env.get("SUPABASE_SECRET_KEY") ?? (() => {
    try {
      const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
      return typeof keys.default === "string" ? keys.default : "";
    } catch {
      return "";
    }
  })();

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "X-Content-Type-Options": "nosniff",
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "Authentication required" }, 401);
  }
  if (!supabaseUrl || !publicKey || !secretKey) {
    return json({ error: "Account security service is not configured" }, 503);
  }

  try {
    const userClient = createClient(supabaseUrl, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json({ error: "Authentication required" }, 401);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);

    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    if (body.action === "change_email") {
      const newEmail = typeof body.newEmail === "string" ? body.newEmail.trim().toLowerCase() : "";
      const token = typeof body.token === "string" ? body.token.trim() : "";
      const currentEmail = user.email?.toLowerCase() ?? "";

      if (!currentEmail || !newEmail || newEmail.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) ||
          newEmail === currentEmail || !/^\d{8}$/.test(token)) {
        return json({ error: "Enter a valid new email and the 8-digit code sent to your current email." }, 400);
      }

      // Verify the reauthentication OTP against this exact signed-in user.
      // The Authorization header binds the reauthentication challenge to the
      // user's existing session; no code is sent to or requested from newEmail.
      const verificationClient = createClient(supabaseUrl, publicKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
      const { data: verified, error: verificationError } =
        await verificationClient.auth.verifyOtp({
          email: user.email!,
          token,
          type: "reauthentication",
        });

      if (verificationError || verified.user?.id !== user.id) {
        return json({ error: "The current-email verification code is invalid or expired." }, 400);
      }

      // The current email has been verified. Apply the requested address
      // directly, without sending a second OTP to the new address.
      const { error: updateError } = await adminClient.auth.admin.updateUserById(
        user.id,
        { email: newEmail, email_confirm: true },
      );
      if (updateError) {
        const duplicate = /already|exists|registered|unique/i.test(updateError.message);
        return json({
          error: duplicate
            ? "This email address is already in use."
            : "Unable to update the email address. Please try again.",
        }, duplicate ? 409 : 400);
      }
      return json({ success: true, email: newEmail });
    }

    if (body.action === "change_password") {
      const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
      if (!user.email || !currentPassword || newPassword.length < 8 ||
          newPassword.length > 128 || currentPassword === newPassword) {
        return json({ error: "Enter your correct current password and a different new password of at least 8 characters." }, 400);
      }

      // Re-authenticate with the supplied current password and ensure it
      // belongs to the bearer-token user before using the privileged update.
      const passwordClient = createClient(supabaseUrl, publicKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
      const { data: passwordCheck, error: passwordError } =
        await passwordClient.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });

      if (passwordError || passwordCheck.user?.id !== user.id) {
        return json({ error: "Current password is incorrect." }, 400);
      }

      const { error: updateError } = await adminClient.auth.admin.updateUserById(
        user.id,
        { password: newPassword },
      );
      if (updateError) return json({ error: "Unable to update the password. Please try again." }, 400);
      return json({ success: true });
    }

    return json({ error: "Unsupported account security action" }, 400);
  } catch {
    // Never log request bodies, OTPs, or passwords.
    return json({ error: "Unable to complete the account security request" }, 500);
  }
});
