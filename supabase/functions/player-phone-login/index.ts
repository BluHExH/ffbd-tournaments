const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const normalizePhone = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (!/^01[3-9]\d{8}$/.test(digits)) return null;
  return digits;
};
Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const body = await request.json().catch(() => null) as { phone?: unknown; password?: unknown } | null;
    const phone = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;
    const password = typeof body?.password === "string" ? body.password : "";
    if (!phone || password.length < 1 || password.length > 256) {
      return json({ error: "Enter a valid 01XXXXXXXXX number and password." }, 400);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
    if (!url || !anonKey || !serviceKey) {
      console.error("Phone login is missing Supabase server configuration.");
      return json({ error: "Phone login is temporarily unavailable." }, 503);
    }

    // The privileged lookup returns candidate emails only to this server-side function.
    // Password verification is still performed by Supabase Auth for every candidate.
    const lookup = await fetch(`${url}/rest/v1/rpc/resolve_player_email_for_phone`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_phone: phone }),
    });
    if (!lookup.ok) {
      console.error("Phone login identity lookup failed with status", lookup.status);
      return json({ error: "Phone login is temporarily unavailable." }, 503);
    }
    const identity = await lookup.json() as { status?: string; email?: string; emails?: string[] };
    const candidates = (Array.isArray(identity.emails) ? identity.emails : identity.email ? [identity.email] : [])
      .filter((email): email is string => typeof email === "string" && email.length > 0)
      .slice(0, 5);
    if (identity.status === "not_found" || identity.status === "invalid" || candidates.length === 0) {
      return json({ error: "Invalid phone number or password." }, 401);
    }

    // When legacy data links one phone to multiple accounts, the password selects
    // the matching account. No email or account data is returned to the client.
    const matches: Record<string, unknown>[] = [];
    for (const email of candidates) {
      const auth = await fetch(`${url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await auth.json().catch(() => ({})) as {
        access_token?: string; refresh_token?: string; token_type?: string; expires_in?: number;
      };
      if (auth.ok && result.access_token && result.refresh_token) {
        matches.push(result);
        continue;
      }
      if (auth.status === 429 || auth.status >= 500) {
        console.error("Phone login Auth verification temporarily failed with status", auth.status);
        return json({ error: "Login is temporarily busy. Please wait a moment and try again." }, 503);
      }
    }

    if (matches.length > 1) {
      return json({ error: "More than one account uses this phone and password. Please sign in with your email address." }, 409);
    }
    if (matches.length === 0) {
      return json({ error: "Invalid phone number or password. If your email is not confirmed, confirm it and try again." }, 401);
    }
    const result = matches[0] as {
      access_token?: string; refresh_token?: string; token_type?: string; expires_in?: number;
    };
    return json({
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      token_type: result.token_type,
      expires_in: result.expires_in,
    });
  } catch (error) {
    console.error("Phone login request failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Phone login is temporarily unavailable." }, 500);
  }
});
