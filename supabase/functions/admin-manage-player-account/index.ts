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

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), c => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

async function readError(response: Response): Promise<string> {
  const raw = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(raw);
    return String(parsed.msg ?? parsed.message ?? parsed.error_description ?? parsed.error ?? raw).slice(0, 500);
  } catch {
    return raw.slice(0, 500) || `HTTP ${response.status}`;
  }
}

async function setAuthBan(userId: string, banDuration: string) {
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
  return { ok: false, status: response.status, message: await readError(response) };
}

async function isAdmin(userId: string, authorization: string): Promise<boolean> {
  const url = new URL("/rest/v1/admins", supabaseUrl);
  url.searchParams.set("id", `eq.${userId}`);
  url.searchParams.set("select", "id");
  const response = await fetch(url, {
    headers: { apikey: publicKey, Authorization: authorization, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Admin verification failed: ${await readError(response)}`);
  const rows = await response.json();
  return Array.isArray(rows) && rows.some((row) => row?.id === userId);
}

async function isTargetAdmin(userId: string): Promise<boolean> {
  const url = new URL("/rest/v1/admins", supabaseUrl);
  url.searchParams.set("id", `eq.${userId}`);
  url.searchParams.set("select", "id");
  const response = await fetch(url, {
    headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Target account verification failed: ${await readError(response)}`);
  const rows = await response.json();
  return Array.isArray(rows) && rows.some((row) => row?.id === userId);
}

async function setDatabaseBan(
  userId: string,
  banned: boolean,
  reason: string,
  banUntil: string | null,
  authorization: string,
) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/admin_set_player_ban`, {
    method: "POST",
    headers: {
      apikey: publicKey,
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_user_id: userId,
      p_banned: banned,
      p_reason: reason,
      p_ban_until: banUntil,
    }),
  });
  if (!response.ok) return { ok: false, message: await readError(response) };
  return { ok: true };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ") || !supabaseUrl || !publicKey || !secretKey) {
    return json({ error: "Authentication or server configuration missing" }, 401);
  }

  try {
    const accessToken = authorization.slice("Bearer ".length).trim();
    // Auth's /user endpoint validates the token signature and session before
    // we rely on any decoded claims below.
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publicKey, Authorization: authorization },
    });
    if (!userResponse.ok) return json({ error: "Authentication required" }, 401);
    const user = await userResponse.json();
    if (!user?.id) return json({ error: "Authentication required" }, 401);

    const claims = decodeJwtPayload(accessToken);
    if (!claims || claims.sub !== user.id || claims.aal !== "aal2") {
      return json({ error: "Elevated administrator verification required. Complete MFA verification and try again." }, 403);
    }

    if (!(await isAdmin(user.id, authorization))) {
      return json({ error: "Administrator access required" }, 403);
    }

    const body = await request.json().catch(() => null) as {
      action?: string; userId?: string; reason?: string; duration?: string;
    } | null;
    if (!body || !/^[0-9a-f-]{36}$/i.test(body.userId ?? "")) {
      return json({ error: "Select a valid player account" }, 400);
    }
    if (body.userId === user.id) {
      return json({ error: "You cannot suspend your own administrator account" }, 400);
    }

    if (await isTargetAdmin(body.userId)) {
      return json({ error: "Administrator accounts cannot be managed as player accounts" }, 400);
    }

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
      const dbResult = await setDatabaseBan(body.userId, true, reason, banUntil, authorization);
      if (!dbResult.ok) return json({ error: dbResult.message }, 400);

      const authResult = await setAuthBan(body.userId, selected.auth);
      if (!authResult.ok) {
        console.error("Player DB ban was saved but Supabase Auth ban failed", {
          status: authResult.status, message: authResult.message,
        });
        return json({
          error: "Database ban is active, but Supabase sign-in restriction could not be applied. Retry the ban action.",
          authStatus: authResult.status,
        }, 503);
      }
      return json({ success: true, status: "banned", banUntil, authBanApplied: true });
    }

    if (body.action === "unban") {
      const dbResult = await setDatabaseBan(
        body.userId, false, "Admin restored account access", null, authorization,
      );
      if (!dbResult.ok) return json({ error: dbResult.message }, 400);

      const authResult = await setAuthBan(body.userId, "none");
      if (!authResult.ok) {
        console.error("Player DB unban was saved but Supabase Auth unban failed", {
          status: authResult.status, message: authResult.message,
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
