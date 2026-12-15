import { useState } from "react";
import { TextInput, View } from "react-native";
import { TranslatedText as Text } from "@/components/TranslatedText";
import { router } from "expo-router";
import { Button } from "@/components/UI";
import { AuthLayout, authStyles as s } from "@/components/AuthLayout";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

export default function ForgotPassword() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const sendCode = async () => {
    setError("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!supabase) {
      setError("App connection is not configured.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail);
      if (resetError) {
        setError(resetError.message.toLowerCase().includes("rate limit")
          ? "Please wait before requesting another code."
          : "Unable to send a verification code right now. Please try again.");
        return;
      }
      setEmail(normalizedEmail);
      setCode("");
      setSent(true);
    } catch {
      setError("Unable to send a verification code right now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setError("");
    if (!supabase) {
      setError("App connection is not configured.");
      return;
    }
    const token = code.trim();
    if (!/^\d{8}$/.test(token)) {
      setError("Enter the 8-digit verification code from your email.");
      return;
    }

    setBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token,
        type: "recovery",
      });
      if (verifyError) {
        setError(verifyError.message.toLowerCase().includes("expired")
          ? "This code has expired. Request a new code."
          : "The verification code is invalid. Check the code and try again.");
        return;
      }
      router.replace({ pathname: "/reset-password", params: { verified: "1" } });
    } catch {
      setError("Unable to verify this code. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="ACCOUNT RECOVERY"
      title={sent ? "Verify your email" : "Forgot your password?"}
      description={sent
        ? "Enter the 8-digit password recovery code sent to your registered email address."
        : "Enter the email address linked to your player account. We will send an 8-digit password recovery code."}
      footer="Remembered your password?"
      footerAction={t("auth.login")}
      onFooterPress={() => router.replace("/login")}
    >
      <View style={{ gap: 7 }}>
        <Text style={s.fieldLabel}>{t("auth.email").toUpperCase()}</Text>
        <TextInput
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setSent(false);
            setCode("");
            setError("");
          }}
          placeholder={t("auth.emailPlaceholder")}
          placeholderTextColor="#64748B"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          style={s.input}
          editable={!busy && !sent}
          onSubmitEditing={sent ? verifyCode : sendCode}
          returnKeyType="send"
        />
      </View>
      {sent ? (
        <View style={{ gap: 7 }}>
          <Text style={s.fieldLabel}>8-DIGIT VERIFICATION CODE</Text>
          <TextInput
            value={code}
            onChangeText={(value) => {
              setCode(value.replace(/\D/g, "").slice(0, 8));
              setError("");
            }}
            placeholder="ENTER 8-DIGIT CODE"
            placeholderTextColor="#64748B"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={8}
            style={s.input}
            editable={!busy}
            onSubmitEditing={verifyCode}
            returnKeyType="go"
          />
        </View>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {!sent ? (
        <Button loading={busy} disabled={busy} onPress={sendCode}>SEND CODE</Button>
      ) : (
        <>
          <Button loading={busy} disabled={busy} onPress={verifyCode}>VERIFY CODE</Button>
          <Button disabled={busy} onPress={sendCode}>RESEND CODE</Button>
        </>
      )}
    </AuthLayout>
  );
}
