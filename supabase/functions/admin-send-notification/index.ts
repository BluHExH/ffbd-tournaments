import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0?target=deno";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";

function getSecretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const single = Deno.env.get("SUPABASE_SECRET_KEY");
  if (single) return single;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return typeof keys.default === "string" ? keys.default : "";
  } catch {
    return "";
  }
}

const secretKey = getSecretKey();

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "X-Content-Type-Options": "nosniff",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (
    !authorization?.startsWith("Bearer ") || !supabaseUrl || !publicKey ||
    !secretKey
  ) {
    return json({ error: "Authentication required" }, 401);
  }

  try {
    const userClient = createClient(supabaseUrl, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) {
      return json({ error: "Authentication required" }, 401);
    }

    const accessToken = authorization.slice("Bearer ".length);
    const [{ data: admin }, { data: claimsData, error: claimsError }] = await Promise.all(
      [
        userClient.from("admins").select("id").eq("id", user.id).maybeSingle(),
        userClient.auth.getClaims(accessToken),
      ],
    );
    if (!admin) {
      return json({ error: "Administrator access required" }, 403);
    }
    // This Edge Function uses a stateless client with the caller's bearer
    // token attached as a global header. getAuthenticatorAssuranceLevel()
    // reads a locally persisted session, which does not exist in this client.
    // Validate the signed JWT claims instead; getClaims verifies the token.
    if (claimsError || claimsData?.claims?.aal !== "aal2") {
      return json(
        { error: "Elevated administrator verification required. Complete MFA verification and try again." },
        403,
      );
    }

    const body = await request.json().catch(() => null) as {
      recipient?: string | string[];
      title?: string;
      message?: string;
      notificationType?: string;
      tournamentId?: string;
    } | null;
    const title = body?.title?.trim() ?? "";
    const message = body?.message?.trim() ?? "";
    const recipient = body?.recipient ?? "all";
    const allowedTypes = new Set([
      "general",
      "tournament",
      "payment",
      "result",
      "account",
    ]);
    const notificationType = allowedTypes.has(body?.notificationType ?? "")
      ? body!.notificationType!
      : "general";
    if (!title || title.length > 100 || !message || message.length > 1000) {
      return json({
        error:
          "A title (max 100 characters) and message (max 1000 characters) are required",
      }, 400);
    }

    const service = createClient(supabaseUrl, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    let userIds: string[] = [];
    if (recipient === "tournament") {
      const tournamentId = body?.tournamentId;
      if (typeof tournamentId !== "string" || !/^[0-9a-f-]{36}$/i.test(tournamentId)) {
        return json({ error: "Select a valid tournament" }, 400);
      }
      // Verify the selected tournament with the caller's authenticated admin
      // client. The admin UI loads this same row through that client; using the
      // service client here caused false verification failures when the project's
      // server-side key configuration differed from the browser API key.
      const { data: tournament, error: tournamentError } = await userClient
        .from("tournaments")
        .select("id,uid,title")
        .eq("id", tournamentId)
        .is("deleted_at", null)
        .maybeSingle();
      if (tournamentError) {
        console.error("Tournament notification verification failed", {
          code: tournamentError.code,
          message: tournamentError.message,
          details: tournamentError.details,
        });
        return json({ error: "Unable to verify tournament: " + tournamentError.message }, 503);
      }
      if (!tournament) return json({ error: "Tournament not found or no longer available" }, 404);

      const bookedUsers = new Set<string>();
      let offset = 0;
      while (true) {
        // Read bookings with the authenticated AAL2 admin session. The
        // tournament_participants_admin_aal2_read RLS policy explicitly grants
        // this access to verified admins, avoiding dependence on a separately
        // configured service-role/secret key for recipient discovery.
        const { data: participants, error: participantError } = await userClient
          .from("tournament_participants")
          .select("user_id")
          .eq("tournament_id", tournamentId)
          .in("status", ["registered", "confirmed"])
          .not("user_id", "is", null)
          .range(offset, offset + 999);
        if (participantError) {
          console.error("Unable to load booked tournament players", {
            code: participantError.code,
            message: participantError.message,
            details: participantError.details,
            hint: participantError.hint,
            tournamentId,
          });
          return json({
            error: "Unable to load booked players for this tournament: " + participantError.message,
          }, 503);
        }
        for (const participant of participants ?? []) {
          if (participant.user_id) bookedUsers.add(participant.user_id);
        }
        if (!participants || participants.length < 1000) break;
        offset += 1000;
        if (offset >= 20000) return json({ error: "Tournament recipient list exceeds the supported limit" }, 413);
      }
      userIds = [...bookedUsers];
      if (!userIds.length) return json({ error: "No players have active bookings in this tournament" }, 404);
    } else if (recipient === "all") {
      let page = 1;
      while (page <= 20) {
        const { data, error } = await service.auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (error) {
          return json({ error: "Unable to load recipient accounts" }, 503);
        }
        userIds.push(...data.users.map((entry) => entry.id));
        if (data.users.length < 1000) break;
        page++;
      }
      if (userIds.length >= 20000) {
        return json({
          error: "Recipient list exceeds the supported broadcast limit",
        }, 413);
      }
    } else if (Array.isArray(recipient)) {
      const selectedIds = [...new Set(recipient)];
      if (selectedIds.length === 0 || selectedIds.length > 2000 || selectedIds.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))) {
        return json({ error: "Select between 1 and 2000 valid player accounts" }, 400);
      }
      const { data: selectedPlayers, error: selectedError } = await service
        .from("player_profiles")
        .select("user_id")
        .in("user_id", selectedIds);
      if (selectedError) return json({ error: "Unable to verify selected accounts" }, 503);
      userIds = (selectedPlayers ?? []).map((player) => player.user_id);
      if (userIds.length !== selectedIds.length) {
        return json({ error: "One or more selected player accounts were not found" }, 404);
      }
    } else if (
      typeof recipient === "string" && /^[0-9a-f-]{36}$/i.test(recipient)
    ) {
      const { data: target, error } = await service.auth.admin.getUserById(
        recipient,
      );
      if (error || !target.user) {
        return json({ error: "Recipient account not found" }, 404);
      }
      userIds = [recipient];
    } else {
      return json({ error: "Invalid recipient" }, 400);
    }

    if (!userIds.length) {
      return json({ error: "No registered accounts found" }, 404);
    }
    const records = userIds.map((user_id) => ({
      user_id,
      title,
      body: message,
      notification_type: notificationType,
    }));
    for (let offset = 0; offset < records.length; offset += 500) {
      const { error } = await service.from("player_notifications").insert(
        records.slice(offset, offset + 500),
      );
      if (error) {
        return json({ error: "Could not save all in-app notifications" }, 503);
      }
    }

    const tokens: { user_id: string; expo_push_token: string }[] = [];
    for (let offset = 0; offset < userIds.length; offset += 500) {
      const { data, error } = await service.from("player_push_tokens")
        .select("user_id,expo_push_token").in(
          "user_id",
          userIds.slice(offset, offset + 500),
        );
      if (error) {
        return json({
          error: "Notifications saved, but push recipients could not be loaded",
        }, 503);
      }
      tokens.push(...(data ?? []));
    }

    let acceptedByPushService = 0;
    let failedPushes = 0;
    const invalidTokens: string[] = [];
    for (let offset = 0; offset < tokens.length; offset += 100) {
      const chunk = tokens.slice(offset, offset + 100);
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(chunk.map((token) => ({
          to: token.expo_push_token,
          title,
          body: message,
          sound: "default",
          priority: "high",
          channelId: "default",
          data: { type: notificationType, tournamentId: recipient === "tournament" ? body?.tournamentId : undefined },
        }))),
      });
      if (!response.ok) {
        failedPushes += chunk.length;
        continue;
      }
      const result = await response.json().catch(() => ({}));
      const tickets = Array.isArray(result?.data) ? result.data : [];
      tickets.forEach(
        (
          ticket: { status?: string; details?: { error?: string } },
          index: number,
        ) => {
          if (ticket.status === "ok") acceptedByPushService++;
          else {
            failedPushes++;
            if (ticket.details?.error === "DeviceNotRegistered") {
              invalidTokens.push(chunk[index].expo_push_token);
            }
          }
        },
      );
    }
    if (invalidTokens.length) {
      await service.from("player_push_tokens").delete().in(
        "expo_push_token",
        invalidTokens,
      );
    }
    return json({
      savedFor: userIds.length,
      pushTokens: tokens.length,
      acceptedByPushService,
      failedPushes,
    });
  } catch {
    return json({ error: "Notification service failed" }, 503);
  }
});
