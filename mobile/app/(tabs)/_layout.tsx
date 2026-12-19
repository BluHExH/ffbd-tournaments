import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "@/lib/theme";
import { useLanguage } from "@/lib/i18n";
import { BRAND } from "@/lib/brand";

function FloatingSupport() {
  const [open, setOpen] = useState(false);
  const openLink = (url: string) => {
    setOpen(false);
    void Linking.openURL(url).catch(() => {});
  };

  return (
    <View pointerEvents="box-none" style={supportStyles.layer}>
      {open && <View style={supportStyles.actions}>
        <Pressable accessibilityLabel="Open Facebook support" onPress={() => openLink(BRAND.social.facebook)} style={[supportStyles.social, { backgroundColor: "#1877F2" }]}>
          <Ionicons name="logo-facebook" size={21} color="#FFFFFF" />
        </Pressable>
        <Pressable accessibilityLabel="Open Telegram support" onPress={() => openLink(BRAND.social.telegram)} style={[supportStyles.social, { backgroundColor: "#229ED9" }]}>
          <Ionicons name="paper-plane" size={19} color="#FFFFFF" />
        </Pressable>
        <Pressable accessibilityLabel="Open WhatsApp support" onPress={() => openLink(BRAND.social.whatsapp)} style={[supportStyles.social, { backgroundColor: "#25D366" }]}>
          <Ionicons name="logo-whatsapp" size={21} color="#FFFFFF" />
        </Pressable>
        <Pressable accessibilityLabel="Open YouTube channel" onPress={() => openLink("https://www.youtube.com/@banglaryournament520")} style={[supportStyles.social, { backgroundColor: "#FF0033" }]}>
          <Ionicons name="logo-youtube" size={21} color="#FFFFFF" />
        </Pressable>
      </View>}
      <Pressable accessibilityRole="button" accessibilityLabel={open ? "Close support links" : "Open support links"} onPress={() => setOpen(value => !value)} style={supportStyles.main}>
        <Ionicons name={open ? "close" : "headset"} size={25} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

export default function TabLayout() {
  const { t } = useLanguage();
  return (
    <View style={supportStyles.root}>
      <Tabs screenOptions={{ headerShown: false, tabBarStyle: { backgroundColor: "#0B1221", borderTopColor: "rgba(255,255,255,.10)", borderTopWidth: 1, height: 68, paddingTop: 8, paddingBottom: 9, elevation: 16 }, tabBarActiveTintColor: theme.accent, tabBarInactiveTintColor: "#718096", tabBarLabelStyle: { fontSize: 10, fontWeight: "800", letterSpacing: .2 } }}>
        <Tabs.Screen name="index" options={{ title: t("nav.home"), tabBarIcon: ({ color, size }) => <Ionicons name="home" color={color} size={size} /> }} />
        <Tabs.Screen name="tournaments" options={{ href: null }} />
        <Tabs.Screen name="my-match" options={{ href: null }} />
        <Tabs.Screen name="results" options={{ title: t("nav.results"), tabBarIcon: ({ color, size }) => <Ionicons name="podium" color={color} size={size} /> }} />
        <Tabs.Screen name="wallet" options={{ title: t("nav.wallet"), tabBarIcon: ({ color, size }) => <Ionicons name="wallet" color={color} size={size} /> }} />
        <Tabs.Screen name="account" options={{ title: t("nav.profile"), tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color} size={size} /> }} />
      </Tabs>
      <FloatingSupport />
    </View>
  );
}

const supportStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#07110B" },
  // Keep all three social shortcuts in a single horizontal row beside
  // the headset launcher, never stacked above it.
  layer: { position: "absolute", right: 14, bottom: 78, flexDirection: "row", alignItems: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, marginRight: 10 },
  main: { width: 54, height: 54, borderRadius: 27, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,.9)", elevation: 10, shadowColor: "#000", shadowOpacity: .3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  social: { width: 43, height: 43, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "rgba(255,255,255,.9)", elevation: 8 },
});
