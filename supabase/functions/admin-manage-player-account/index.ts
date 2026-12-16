import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0?target=deno";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? (() => {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return typeof keys.default === "string" ? keys.default : "";
  } catch { return ""; }
})();

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "X-Content-Type-Options": "nosniff",
};
function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

async function setAuthBan(userId: string, banDuration: string): Promise<{ ok: boolean; status: number; message?: string }> {
  // Use the Auth Admin REST endpoint directly. The supabase-js admin wrapper
  // can load Node process polyfills that trigger Deno.core.runMicrotasks
  // runtime errors in the hosted Edge Runtime during shutdown.
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ban_duration: banDuration }),
  });
  if (response.ok) return { ok: true, status: response.status };
  const message = (await response.text()).slice(0, 500);
  return { ok: false, status: response.status, message };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !publicKey || !secretKey) {
    return json({ error: "Authentication required" }, 401);
  }

  try {
    const userClient = createClient(supabaseUrl, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json({ error: "Authentication required" }, 401);
    const accessToken = authorization.slice("Bearer ".length);
    const [{ data: admin }, { data: claimsData, error: claimsError }] = await Promise.all([
      userClient.from("admins").select("id").eq("id", user.id).maybeSingle(),
      userClient.auth.getClaims(accessToken),
    ]);
    if (!admin) return json({ error: "Administrator access required" }, 403);
    if (claimsError || claimsData?.claims?.aal !== "aal2") {
      return json({ error: "Elevated administrator verification required. Complete MFA verification and try again." }, 403);
    }

    const body = await request.json().catch(() => null) as {
      action?: string; userId?: string; reason?: string; duration?: string;
    } | null;
    if (!body || !/^[0-9a-f-]{36}$/i.test(body.userId ?? "")) return json({ error: "Select a valid player account" }, 400);
    if (body.userId === user.id) return json({ error: "You cannot suspend your own administrator account" }, 400);

    const service = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: targetAdmin, error: targetAdminError } = await service.from("admins")
      .select("id").eq("id", body.userId).maybeSingle();
    if (targetAdminError) return json({ error: "Unable to verify target account" }, 503);
    if (targetAdmin) return json({ error: "Administrator accounts cannot be managed as player accounts" }, 400);

    if (body.action === "ban") {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      const duration = body.duration ?? "";
      const durationMap: Record<string, { auth: string; milliseconds: number }> = {
        "1h": { auth: "1h", milliseconds: 60 * 60 * 1000 },
        "24h": { auth: "24h", milliseconds: 24 * 60 * 60 * 1000 },
        "7d": { auth: "168h", milliseconds: 7 * 24 * 60 * 60 * 1000 },
        "30d": { auth: "720h", milliseconds: 30 * 24 * 60 * 60 * 1000 },
        "permanent": { auth: "876000h", milliseconds: 0 },
      };
      const selected = durationMap[duration];
      if (reason.length < 5 || reason.length > 500 || !selected) {
        return json({ error: "Provide a valid ban reason and duration" }, 400);
      }
      const banUntil = selected.milliseconds ? new Date(Date.now() + selected.milliseconds).toISOString() : null;
      const { error: dbError } = await userClient.rpc("admin_set_player_ban", {
        p_user_id: body.userId, p_banned: true, p_reason: reason, p_ban_until: banUntil,
      });
      if (dbError) return json({ error: dbError.message }, 400);

      const authResult = await setAuthBan(body.userId, selected.auth);
      if (!authResult.ok) {
        console.error("Player DB ban was saved but Supabase Auth ban failed", {
          status: authResult.status,
          message: authResult.message,
        });
        return json({
          error: "Database ban is active, but Supabase sign-in restriction could not be applied. Retry the ban action.",
          authStatus: authResult.status,
        }, 503);
      }
      return json({ success: true, status: "banned", banUntil, authBanApplied: true });
    }

    if (body.action === "unban") {
      const { error: dbError } = await userClient.rpc("admin_set_player_ban", {
        p_user_id: body.userId, p_banned: false, p_reason: "Admin restored account access", p_ban_until: null,
      });
      if (dbError) return json({ error: dbError.message }, 400);
      const authResult = await setAuthBan(body.userId, "none");
      if (!authResult.ok) {
        console.error("Player DB unban was saved but Supabase Auth unban failed", {
          status: authResult.status,
          message: authResult.message,
        });
        return json({
          error: "Database access is restored, but Supabase Auth still has a ban. Retry Unban to finish restoring sign-in.",
          authStatus: authResult.status,
        }, 503);
      }
      return json({ success: true, status: "active", authBanApplied: true });
    }

    return json({ error: "Unsupported account action" }, 400);
  } catch (error) {
    console.error("Admin player account action failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Unable to complete the player account action" }, 500);
  }
});
