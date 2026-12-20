import appIcon from "../banglar-tournaments-app-icon.png";
import { useEffect, useState, type PropsWithChildren } from "react";
import { AppState, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { theme } from "@/lib/theme";
import {TranslatedText as Text} from "@/components/TranslatedText";
import { supabase } from "@/lib/supabase";
import { LanguageProvider } from "@/lib/i18n";
import { setPendingRecoveryUrl } from "@/lib/recovery";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function DeviceServices() {
  useEffect(() => {
    const db = supabase;
    if (!db) {
      console.warn("[PushRegistration] Supabase client is unavailable.");
      return;
    }

    let mounted = true;
    let currentUserId: string | null = null;
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let registeringPush = false;
    let lastRegisteredUserId: string | null = null;
    let lastRegisteredToken: string | null = null;

    const describeError = (error: unknown) => {
      if (error instanceof Error) return error.message;
      if (typeof error === "object" && error !== null) {
        const value = error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown };
        return {
          message: typeof value.message === "string" ? value.message : "Unknown error",
          code: value.code,
          details: value.details,
          hint: value.hint,
        };
      }
      return String(error);
    };

    const touchPresence = async () => {
      if (!currentUserId || AppState.currentState !== "active") return;
      try {
        const { error } = await db.rpc("touch_my_presence", { p_platform: Platform.OS });
        if (error) console.warn("[Presence] Update failed:", describeError(error));
      } catch (error) {
        console.warn("[Presence] Update threw:", describeError(error));
      }
    };

    const registerPush = async (userId: string) => {
      if (!mounted || !userId || registeringPush) return;
      if (!Device.isDevice) {
        console.info("[PushRegistration] Skipped: this is not a physical device.");
        return;
      }

      registeringPush = true;
      let stage = "start";
      try {
        if (Platform.OS === "android") {
          stage = "android-notification-channel";
          await Notifications.setNotificationChannelAsync("default", {
            name: "General notifications",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#FF5C00",
          });
        }

        stage = "notification-permission";
        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          permission = await Notifications.requestPermissionsAsync();
        }
        if (!permission.granted) {
          console.warn("[PushRegistration] Permission not granted:", {
            status: permission.status,
            canAskAgain: permission.canAskAgain,
          });
          return;
        }
        if (!mounted) return;

        stage = "expo-project-id";
        const projectId =
          Constants.easConfig?.projectId ??
          Constants.expoConfig?.extra?.eas?.projectId;
        if (!projectId) {
          console.error("[PushRegistration] EAS projectId is missing from the app configuration.");
          return;
        }

        stage = "expo-token";
        const token = await Notifications.getExpoPushTokenAsync({ projectId });
        if (!mounted || !token.data) {
          console.error("[PushRegistration] Expo returned an empty push token.");
          return;
        }

        if (lastRegisteredUserId === userId && lastRegisteredToken === token.data) {
          console.info("[PushRegistration] Token is already registered for the current session.");
          return;
        }

        stage = "supabase-token-registration";
        const { error } = await db.rpc("register_my_push_token", {
          p_token: token.data,
          p_platform: Platform.OS === "ios" ? "ios" : "android",
        });
        if (error) {
          console.error("[PushRegistration] Supabase RPC failed:", describeError(error));
          return;
        }

        lastRegisteredUserId = userId;
        lastRegisteredToken = token.data;
        console.info("[PushRegistration] Token registration succeeded.", {
          platform: Platform.OS,
          userId,
        });
      } catch (error) {
        console.error(`[PushRegistration] Failed at stage "${stage}":`, describeError(error));
      } finally {
        registeringPush = false;
      }
    };

    const activate = async (userId: string | null) => {
      currentUserId = userId;
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      if (!userId) {
        lastRegisteredUserId = null;
        lastRegisteredToken = null;
        return;
      }
      await touchPresence();
      if (!mounted) return;
      heartbeat = setInterval(() => { void touchPresence(); }, 60_000);
      void registerPush(userId);
    };

    void db.auth.getSession().then(({ data, error }) => {
      if (error) console.warn("[PushRegistration] Could not read auth session:", describeError(error));
      if (mounted) void activate(data.session?.user.id ?? null);
    }).catch((error) => {
      console.error("[PushRegistration] Auth session lookup threw:", describeError(error));
    });

    const { data: auth } = db.auth.onAuthStateChange((_event, session) => {
      void activate(session?.user.id ?? null);
    });

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void touchPresence();
        if (currentUserId) void registerPush(currentUserId);
      }
    });

    return () => {
      mounted = false;
      if (heartbeat) clearInterval(heartbeat);
      auth.subscription.unsubscribe();
      appState.remove();
    };
  }, []);
  return null;
}
function StartupScreen() {
  return (
    <View style={styles.startup}>
      <Image
        source={appIcon}
        style={styles.logo}
        resizeMode="contain"
      />
      <Text style={styles.brand}>
        BANGLAR <Text style={styles.accent}>TOURNAMENTS</Text>
      </Text>
      <ActivityIndicator size="small" color={theme.accent} style={styles.spinner} />
      <Text style={styles.caption}>GETTING THINGS READY…</Text>
    </View>
  );
}

function isRecoveryUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const value = url.toLowerCase();
  return (
    value.includes("reset-password") ||
    value.includes("type=recovery") ||
    value.includes("token_hash=") ||
    value.includes("access_token=")
  );
}

function AuthGate({ children }: PropsWithChildren) {
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [isBanned, setIsBanned] = useState(false);
  const [forceUpdate, setForceUpdate] = useState<{ url: string; version: string } | null>(null);
  const [forceUpdateChecked, setForceUpdateChecked] = useState(false);
  useEffect(() => {
    const db = supabase;
    if (Platform.OS !== "android") { setForceUpdateChecked(true); return; }
    if (!db) {
      console.error("[ForceUpdate] Supabase client is unavailable; update settings cannot be checked.");
      setForceUpdateChecked(true);
      return;
    }

    let active = true;
    let checking = false;
    const compareVersions = (current: string, required: string) => {
      const parse = (version: string) => version.trim().replace(/^v/i, "").split(".").map((part) => {
        if (!/^\\d+$/.test(part)) return NaN;
        return Number(part);
      });
      const a = parse(current), b = parse(required);
      if (!a.length || !b.length || [...a, ...b].some((part) => !Number.isSafeInteger(part) || part < 0)) return null;
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const left = a[i] ?? 0, right = b[i] ?? 0;
        if (left !== right) return left < right;
      }
      return false;
    };

    const check = async () => {
      if (!active || checking) return;
      checking = true;
      try {
        const { data, error } = await db
          .from("website_settings")
          .select("key,value")
          .in("key", ["force_update_enabled", "force_update_url", "force_update_version"]);
        if (!active) return;
        if (error) {
          console.error("[ForceUpdate] Failed to load website_settings:", error.message, error.code);
          // Do not lock players out during a temporary network/database outage.
          // The foreground listener and 30-second poll will retry automatically.
          setForceUpdateChecked(true);
          return;
        }

        const values = Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
        const currentVersion = String(
          Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? ""
        ).trim();
        const requiredVersion = String(values.force_update_version ?? "").trim();
        const downloadUrl = String(values.force_update_url ?? "").trim();
        const enabled = String(values.force_update_enabled ?? "false").trim().toLowerCase() === "true";
        const isOlder = currentVersion && requiredVersion
          ? compareVersions(currentVersion, requiredVersion)
          : null;

        console.info("[ForceUpdate] Version check:", {
          currentVersion: currentVersion || "unavailable",
          requiredVersion: requiredVersion || "not configured",
          enabled,
          settingsRows: data?.length ?? 0,
          isOlder,
        });

        if (enabled && isOlder === true && /^https:\\/\\//i.test(downloadUrl)) {
          setForceUpdate({ url: downloadUrl, version: requiredVersion });
        } else {
          setForceUpdate(null);
          if (enabled && isOlder === null) {
            console.error("[ForceUpdate] Invalid or unavailable app version; refusing to silently compare versions.");
          }
          if (enabled && isOlder === true && !/^https:\\/\\//i.test(downloadUrl)) {
            console.error("[ForceUpdate] Required update URL is missing or is not HTTPS.");
          }
        }
        setForceUpdateChecked(true);
      } catch (error) {
        console.error("[ForceUpdate] Unexpected update-check failure:", error);
        setForceUpdateChecked(true);
      } finally {
        checking = false;
      }
    };

    void check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    const updatePoll = setInterval(() => {
      if (AppState.currentState === "active") void check();
    }, 30_000);
    return () => {
      active = false;
      clearInterval(updatePoll);
      subscription.remove();
    };
  }, []);

  const router = useRouter();
  const segments = useSegments();

  // Capture recovery links before navigation (cold start + warm app).
  useEffect(() => {
    let active = true;

    const handle = (url: string | null) => {
      if (!url || !active || !isRecoveryUrl(url)) return;
      // The reset screen also listens for warm links. Keep a pending URL only
      // when navigating to that screen from somewhere else.
      if ((segments[0] as string | undefined) !== "reset-password") {
        setPendingRecoveryUrl(url);
      }
      router.replace("/reset-password");
    };

    const sub = Linking.addEventListener("url", (e) => handle(e.url));
    void Linking.getInitialURL()
      .then(handle)
      .catch(() => {});

    return () => {
      active = false;
      sub.remove();
    };
  }, [router, segments]);

  useEffect(() => {
    const db = supabase;
    if (!db) {
      setHasSession(false);
      return;
    }
    let active = true;
    const validateSession = async (session: { user: { id: string } } | null) => {
      if (!active) return;
      if (!session) {
        const savedBan = await SecureStore.getItemAsync("player_ban_notice").catch(() => null);
        if (!active) return;
        setIsBanned(Boolean(savedBan));
        setHasSession(false);
        return;
      }

      // Check the authoritative account status whenever a session is restored,
      // signed in, refreshed, or the app returns to the foreground.
      const { data: profile, error } = await db
        .from("player_profiles")
        .select("account_status,ban_until,ban_reason")
        .eq("user_id", session.user.id)
        .maybeSingle();

      if (!active) return;
      // Never treat a failed profile request as an unban. Keep the current gate
      // state and let the foreground poll retry when connectivity returns.
      if (error) return;

      const stillBanned = profile?.account_status === "banned" &&
        (!profile.ban_until || new Date(profile.ban_until).getTime() > Date.now());
      if (stillBanned) {
        const notice = {
          reason: profile?.ban_reason || "Account suspended by tournament administration.",
          banUntil: profile?.ban_until ?? null,
          savedAt: new Date().toISOString(),
        };
        await SecureStore.setItemAsync("player_ban_notice", JSON.stringify(notice));
        if (!active) return;
        setIsBanned(true);
        setHasSession(false);
        // Keep the authenticated session while the ban screen is shown.
        // This allows an admin unban to restore the same account automatically.
        return;
      }

      // An active account (including an expired timed ban) clears the local
      // notice so an unbanned player is never trapped on the suspension screen.
      await SecureStore.deleteItemAsync("player_ban_notice").catch(() => {});
      if (!active) return;
      setIsBanned(false);
      setHasSession(true);
    };

    const refreshSessionStatus = async () => {
      const { data } = await db.auth.getSession();
      await validateSession(data.session);
    };

    void refreshSessionStatus();
    const { data: listener } = db.auth.onAuthStateChange(
      (_event, session) => {
        // Defer Supabase reads until after the auth callback releases its lock.
        setTimeout(() => { void validateSession(session); }, 0);
      }
    );
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshSessionStatus();
    });
    // Poll the authoritative ban state while the app is open so an admin ban
    // ejects an already-authenticated player without requiring an app restart.
    const statusInterval = setInterval(() => {
      if (AppState.currentState === "active") void refreshSessionStatus();
    }, 10_000);
    return () => {
      active = false;
      clearInterval(statusInterval);
      listener.subscription.unsubscribe();
      appState.remove();
    };
  }, []);

  useEffect(() => {
    if (hasSession === null) return;
    const first = segments[0] as string | undefined;
    const recoveryRoute = first === "reset-password";
    const authRoute =
      first === "login" ||
      first === "register" ||
      first === "forgot-password" ||
      recoveryRoute;
    const routeUser = async () => {
      if (isBanned && first !== "banned" && first !== "register") {
        router.replace("/banned");
        return;
      }
      if (hasSession && (first === "banned" || !first || first === "index" || authRoute) && !recoveryRoute) {
        // A successful unban keeps the same auth session. Explicitly leave the
        // ban route when the authoritative profile check returns active.
        router.replace("/(tabs)");
        return;
      }
      if (!hasSession && !isBanned && !authRoute) router.replace("/login");
    };
    void routeUser();
  }, [hasSession, isBanned, segments, router]);


  if (!forceUpdateChecked) return <StartupScreen />;

  if (forceUpdate) {
    return <View style={styles.updateGate}>
      <View style={styles.updateIcon}><Text style={styles.updateIconText}>↑</Text></View>
      <Text style={styles.updateTitle}>UPDATE REQUIRED</Text>
      <Text style={styles.updateSubtitle}>A new version of BANGLAR TOURNAMENTS is available.</Text>
      <View style={styles.updateCard}><Text style={styles.updateCardTitle}>Please update to continue</Text><Text style={styles.updateCardBody}>Your current app version is no longer supported. Install version {forceUpdate.version} to continue using tournaments, wallet and other features.</Text></View>
      <Pressable style={styles.updateButton} onPress={() => { void Linking.openURL(forceUpdate.url).catch(() => {}); }}><Text style={styles.updateButtonText}>UPDATE NOW</Text></Pressable>
      <Text style={styles.updateFooter}>You must install the latest version to continue.</Text>
    </View>;
  }

  if (hasSession === null) return <StartupScreen />;

  const first = segments[0] as string | undefined;
  const recoveryRoute = first === "reset-password";
  const authRoute =
    first === "login" ||
    first === "register" ||
    first === "forgot-password" ||
    recoveryRoute;

  if (isBanned && first !== "banned" && first !== "register") return <StartupScreen />;
  if ((hasSession && authRoute && !recoveryRoute) || (!hasSession && !isBanned && !authRoute))
    return <StartupScreen />;

  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <LanguageProvider>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <DeviceServices />
        <AuthGate>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.background },
              animation: "fade",
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="banned" />
            <Stack.Screen name="forgot-password" />
            <Stack.Screen name="reset-password" />
          </Stack>
        </AuthGate>
      </SafeAreaProvider>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  updateGate: { flex: 1, backgroundColor: "#07110B", alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  updateIcon: { width: 76, height: 76, borderRadius: 24, backgroundColor: "rgba(255,92,0,.14)", borderWidth: 1, borderColor: "rgba(255,113,48,.35)", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  updateIconText: { color: theme.accent, fontSize: 44, fontWeight: "900", lineHeight: 50 },
  updateTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "900", letterSpacing: 1.5, textAlign: "center" },
  updateSubtitle: { color: "rgba(255,255,255,.62)", fontSize: 13, textAlign: "center", marginTop: 10, lineHeight: 20 },
  updateCard: { width: "100%", marginTop: 28, padding: 18, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,113,48,.25)", backgroundColor: "#121C2E" },
  updateCardTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  updateCardBody: { color: "rgba(255,255,255,.62)", fontSize: 12, lineHeight: 19, marginTop: 8 },
  updateButton: { width: "100%", height: 52, borderRadius: 14, backgroundColor: "#FF5C00", alignItems: "center", justifyContent: "center", marginTop: 22 },
  updateButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "900", letterSpacing: 1 },
  updateFooter: { color: "rgba(255,255,255,.35)", fontSize: 10, marginTop: 16, textAlign: "center" },
  startup: {
    flex: 1,
    backgroundColor: "#07110B",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { width: 96, height: 96, marginBottom: 18 },
  brand: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  accent: { color: theme.accent },
  spinner: { marginTop: 34 },
  caption: {
    marginTop: 12,
    color: "rgba(255,255,255,.42)",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 2,
  },
});
