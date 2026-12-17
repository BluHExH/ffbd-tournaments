import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import { TranslatedText as Text } from "@/components/TranslatedText";
import { theme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

type BanNotice = { reason?: string; banUntil?: string | null; savedAt?: string };

function formatRemaining(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return days > 0
    ? `${days}d ${hours}h ${minutes}m ${seconds}s`
    : `${hours}h ${minutes}m ${seconds}s`;
}

export default function BannedScreen() {
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [notice, setNotice] = useState<BanNotice | null>(null);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    void SecureStore.getItemAsync("player_ban_notice").then((raw) => {
      if (!mounted) return;
      try {
        setNotice(raw ? JSON.parse(raw) as BanNotice : null);
      } catch {
        setNotice(null);
      }
      setLoading(false);
    }).catch(() => setLoading(false));
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const expiry = useMemo(() => notice?.banUntil ? new Date(notice.banUntil).getTime() : null, [notice?.banUntil]);
  const remaining = expiry === null ? null : Math.max(0, expiry - now);
  const expired = remaining !== null && remaining <= 0;

  return (
    <View style={styles.screen}>
      {loading ? <ActivityIndicator color={theme.accent} size="large" /> : <>
        <View style={styles.icon}><Text style={styles.iconText}>!</Text></View>
        <Text style={styles.brand}>BANGLAR TOURNAMENTS</Text>
        <Text style={styles.heading}>{expired ? "BAN PERIOD ENDED" : "ACCOUNT BANNED"}</Text>
        <Text style={styles.description}>
          {expired
            ? "Your temporary suspension period has ended. You can try signing in again."
            : "Your access to BANGLAR TOURNAMENTS has been suspended by the administration."}
        </Text>
        <View style={styles.detail}>
          <Text style={styles.label}>BAN TYPE</Text>
          <Text style={styles.value}>{expiry === null ? "PERMANENT BAN" : expired ? "TEMPORARY BAN — EXPIRED" : "TEMPORARY BAN"}</Text>
          <View style={styles.separator} />
          <Text style={styles.label}>REASON</Text>
          <Text style={styles.reason}>{notice?.reason?.trim() || "No reason was provided. Please contact support."}</Text>
          <View style={styles.separator} />
          <Text style={styles.label}>{expiry === null ? "DURATION" : expired ? "STATUS" : "TIME REMAINING"}</Text>
          <Text style={styles.timer}>{expiry === null ? "PERMANENT" : expired ? "00h 00m 00s" : formatRemaining(remaining ?? 0)}</Text>
          {expiry !== null && <Text style={styles.until}>Ends: {new Date(expiry).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })} (Bangladesh time)</Text>}
        </View>
        <Pressable
          style={styles.primary}
          disabled={creatingAccount}
          onPress={async () => {
            if (creatingAccount) return;
            setCreatingAccount(true);
            try {
              await supabase?.auth.signOut({ scope: "local" });
              await SecureStore.deleteItemAsync("player_ban_notice").catch(() => {});
              router.replace("/register");
            } finally {
              setCreatingAccount(false);
            }
          }}
        >
          <Text style={styles.primaryText}>{creatingAccount ? "PLEASE WAIT…" : "CREATE NEW ACCOUNT"}</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={() => router.replace("/login")}>
          <Text style={styles.secondaryText}>TRY SIGNING IN</Text>
        </Pressable>
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#050A12", alignItems: "center", justifyContent: "center", padding: 24 },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(239,68,68,.13)", borderWidth: 1, borderColor: "rgba(239,68,68,.45)", alignItems: "center", justifyContent: "center", marginBottom: 20 },
  iconText: { color: "#F87171", fontSize: 38, fontWeight: "900" },
  brand: { color: "#94A3B8", fontSize: 11, fontWeight: "900", letterSpacing: 2, marginBottom: 14 },
  heading: { color: "#F87171", fontSize: 25, fontWeight: "900", letterSpacing: 1, textAlign: "center" },
  description: { color: "#CBD5E1", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 12, marginBottom: 24 },
  detail: { width: "100%", borderRadius: 18, padding: 18, backgroundColor: "#111B2B", borderWidth: 1, borderColor: "rgba(255,255,255,.10)" },
  label: { color: "#94A3B8", fontSize: 9, fontWeight: "900", letterSpacing: 1.4 },
  value: { color: "#FCA5A5", fontSize: 14, fontWeight: "900", marginTop: 7 },
  reason: { color: "#F8FAFC", fontSize: 14, lineHeight: 21, marginTop: 7 },
  separator: { height: 1, backgroundColor: "rgba(255,255,255,.09)", marginVertical: 14 },
  timer: { color: "#FDBA74", fontSize: 25, fontWeight: "900", fontVariant: ["tabular-nums"], marginTop: 7 },
  until: { color: "#64748B", fontSize: 10, marginTop: 7 },
  primary: { width: "100%", height: 50, borderRadius: 13, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center", marginTop: 20 },
  primaryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900", letterSpacing: .8 },
  secondary: { padding: 14, marginTop: 4 },
  secondaryText: { color: "#94A3B8", fontSize: 11, fontWeight: "800" },
});
