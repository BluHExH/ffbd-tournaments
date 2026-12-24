import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0?target=deno";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? (() => {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return typeof keys.default === "string" ? keys.default : "";
  } catch { return ""; }
})();
const siteUrl = (Deno.env.get("SITE_URL") ?? "https://ffbd-tournaments.vercel.app").replace(/\/$/, "");
const allowedOrigin = "https://ffbd-tournaments.vercel.app";
const MAIN_OWNER_ID = "cdbd4524-9da7-47fa-bae0-58a960e1fc0f";
const headers = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "Vary": "Origin",
  "X-Content-Type-Options": "nosniff",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), c => c.charCodeAt(0))));
  } catch { return null; }
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    if (origin !== allowedOrigin) return new Response("Forbidden", { status: 403 });
    return new Response("ok", { headers });
  }
  if (origin !== allowedOrigin) return json({ error: "Forbidden" }, 403);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ") || !supabaseUrl || !publicKey || !secretKey) {
    return json({ error: "Authentication or server configuration missing" }, 401);
  }

  try {
    const accessToken = authorization.slice("Bearer ".length).trim();
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publicKey, Authorization: authorization },
    });
    if (!userResponse.ok) return json({ error: "Authentication required" }, 401);
    const user = await userResponse.json();
    const claims = decodeJwtPayload(accessToken);
    if (!user?.id || claims?.sub !== user.id || claims?.aal !== "aal2") {
      return json({ error: "Complete authenticator verification before managing admins." }, 403);
    }

    const service = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: caller, error: callerError } = await service
      .from("admins").select("id").eq("id", user.id).maybeSingle();
    if (callerError || !caller) return json({ error: "Administrator access required" }, 403);

    const body = await request.json().catch(() => null) as {
      action?: string; email?: string; userId?: string;
    } | null;
    if (!body || !["list", "add", "remove"].includes(body.action ?? "")) {
      return json({ error: "Invalid admin management action" }, 400);
    }

    if (body.action === "list") {
      const { data, error } = await service.from("admins")
        .select("id,email,name,created_at").order("created_at", { ascending: true });
      if (error) return json({ error: "Unable to load administrators" }, 503);
      return json({ admins: data ?? [], maxAdmins: 3, isOwner: user.id === MAIN_OWNER_ID, ownerId: MAIN_OWNER_ID });
    }

    // Only the fixed Main Owner may grant or revoke administrator access.
    if (user.id !== MAIN_OWNER_ID) {
      return json({ error: "Only the Main Owner can add or remove administrator access." }, 403);
    }

    if (body.action === "add") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: "Enter a valid email address." }, 400);
      }
      const { count, error: countError } = await service.from("admins")
        .select("id", { count: "exact", head: true });
      if (countError) return json({ error: "Unable to verify administrator capacity." }, 503);
      if ((count ?? 0) >= 3) return json({ error: "The maximum of 3 administrators has been reached." }, 409);

      let matchedUser: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null = null;
      for (let page = 1; page <= 20 && !matchedUser; page++) {
        const { data, error } = await service.auth.admin.listUsers({ page, perPage: 500 });
        if (error) return json({ error: "Unable to verify the email account." }, 503);
        matchedUser = (data.users.find((candidate) => candidate.email?.toLowerCase() === email) as typeof matchedUser) ?? null;
        if (data.users.length < 500) break;
      }

      let invitedUser = false;
      if (!matchedUser) {
        const redirectTo = `${siteUrl}/auth/callback?next=/admin/accept-invite`;
        const { data, error } = await service.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (error || !data.user) return json({ error: error?.message ?? "Unable to send the administrator invitation." }, 400);
        matchedUser = data.user;
        invitedUser = true;
      }

      const displayName = String(matchedUser.user_metadata?.full_name ?? matchedUser.user_metadata?.name ?? email.split("@")[0]).slice(0, 120);
      const { error: insertError } = await service.from("admins").insert({
        id: matchedUser.id, email, name: displayName,
      });
      if (insertError) {
        if (invitedUser) await service.auth.admin.deleteUser(matchedUser.id);
        if (insertError.code === "23505") return json({ error: "This account is already an administrator." }, 409);
        if (/maximum of 3|administrator limit/i.test(insertError.message)) return json({ error: "The maximum of 3 administrators has been reached." }, 409);
        return json({ error: "Unable to add this administrator." }, 503);
      }
      return json({
        success: true,
        invited: invitedUser,
        message: invitedUser
          ? "Invitation email sent. The new admin must set a password, then scan the authenticator QR code."
          : "Existing account added. The admin must complete authenticator setup if not already enrolled.",
      });
    }

    const targetId = typeof body.userId === "string" ? body.userId : "";
    if (!/^[0-9a-f-]{36}$/i.test(targetId)) return json({ error: "Select a valid administrator." }, 400);
    if (targetId === MAIN_OWNER_ID) return json({ error: "The Main Owner account is permanently protected and cannot be removed." }, 403);
    if (targetId === user.id) return json({ error: "You cannot remove your own administrator access." }, 400);
    const { count, error: countError } = await service.from("admins")
      .select("id", { count: "exact", head: true });
    if (countError) return json({ error: "Unable to verify administrator count." }, 503);
    if ((count ?? 0) <= 1) return json({ error: "At least one administrator must remain." }, 409);
    const { error: deleteError } = await service.from("admins").delete().eq("id", targetId);
    if (deleteError) return json({ error: "Unable to remove administrator access." }, 503);
    return json({ success: true, message: "Administrator access removed. The Auth account itself was not deleted." });
  } catch {
    return json({ error: "Unable to complete administrator management." }, 503);
  }
});
