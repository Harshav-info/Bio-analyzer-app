import { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { theme as C } from '../theme';
import { LucideIcon } from '../components/LucideIcon';
import { useAuth } from './AuthProvider';

type Mode = 'login' | 'signup';
type Banner = { kind: 'error' | 'info'; text: string } | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 6; // Supabase default minimum; the server may enforce stricter rules.

export function AuthScreen() {
  const { signIn, signUp, resendConfirmation } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  const [resendEmail, setResendEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setBanner(null);
    setResendEmail(null);
    setPassword('');
    setConfirm('');
  };

  const validate = (): string | null => {
    if (!EMAIL_RE.test(email.trim())) return 'Please enter a valid email address.';
    if (!password) return 'Please enter your password.';
    if (mode === 'signup') {
      if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
      if (password !== confirm) return 'Passwords do not match.';
    }
    return null;
  };

  const submit = async () => {
    if (submitting) return;
    const problem = validate();
    if (problem) {
      setBanner({ kind: 'error', text: problem });
      return;
    }
    setSubmitting(true);
    setBanner(null);
    setResendEmail(null);
    const cleanEmail = email.trim().toLowerCase();

    if (mode === 'login') {
      const res = await signIn(cleanEmail, password);
      if (res.status === 'error') {
        setBanner({ kind: 'error', text: res.error.message });
        if (res.error.needsConfirmation) setResendEmail(cleanEmail);
      }
      // On success, AuthGate switches to the dashboard via onAuthStateChange.
    } else {
      const res = await signUp(cleanEmail, password);
      if (res.status === 'error') {
        setBanner({ kind: 'error', text: res.error.message });
        if (res.error.suggestLogin) setMode('login');
      } else if (res.status === 'confirmation_required') {
        setBanner({
          kind: 'info',
          text: `Account created. We sent a confirmation link to ${res.email}. Confirm your email, then log in.`,
        });
        setResendEmail(res.email);
        setMode('login');
        setPassword('');
        setConfirm('');
      }
    }
    setSubmitting(false);
  };

  const resend = async () => {
    if (!resendEmail || resending) return;
    setResending(true);
    const { error } = await resendConfirmation(resendEmail);
    setBanner(
      error
        ? { kind: 'error', text: error.message }
        : { kind: 'info', text: `Confirmation email re-sent to ${resendEmail}.` }
    );
    setResending(false);
  };

  const isSignup = mode === 'signup';

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <View style={styles.logoIcon}><LucideIcon name="dna" size={22} color={C.onNavy} /></View>
          <Text style={styles.logoText}>BioAnalyzer</Text>
          <Text style={styles.tagline}>DNA · FASTA · MOTIF · PHYLO · 3D STRUCTURE</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.modeRow}>
            {(['login', 'signup'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                testID={`auth-mode-${m}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                aria-selected={mode === m}
                style={[styles.modeBtn, mode === m && styles.modeBtnActive]}
                onPress={() => switchMode(m)}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeText, mode === m && styles.modeTextActive]}>
                  {m === 'login' ? 'Log in' : 'Sign up'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.title}>{isSignup ? 'Create your account' : 'Welcome back'}</Text>
          <Text style={styles.subtitle}>
            {isSignup
              ? 'One account for BioAnalyzer on Android, iOS and the web.'
              : 'Log in to continue to your BioAnalyzer workspace.'}
          </Text>

          {banner && (
            <View
              testID={banner.kind === 'error' ? 'auth-error' : 'auth-info'}
              accessibilityLiveRegion="polite"
              style={[styles.banner, banner.kind === 'error' ? styles.bannerError : styles.bannerInfo]}
            >
              <Text style={[styles.bannerText, { color: banner.kind === 'error' ? C.warn : C.accent }]}>
                {banner.text}
              </Text>
              {resendEmail && (
                <TouchableOpacity testID="auth-resend" onPress={resend} disabled={resending} style={styles.resendBtn}>
                  <Text style={styles.resendText}>{resending ? 'Sending…' : 'Resend confirmation email'}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <Text style={styles.label}>EMAIL</Text>
          <TextInput
            testID="auth-email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={C.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            style={styles.input}
            editable={!submitting}
            returnKeyType="next"
          />

          <Text style={styles.label}>PASSWORD</Text>
          <View style={styles.passwordRow}>
            <TextInput
              testID="auth-password"
              value={password}
              onChangeText={setPassword}
              placeholder={isSignup ? `At least ${MIN_PASSWORD} characters` : 'Your password'}
              placeholderTextColor={C.muted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              textContentType={isSignup ? 'newPassword' : 'password'}
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              editable={!submitting}
              onSubmitEditing={isSignup ? undefined : submit}
              returnKeyType={isSignup ? 'next' : 'go'}
            />
            <TouchableOpacity
              testID="auth-toggle-password"
              onPress={() => setShowPassword((s) => !s)}
              style={styles.showBtn}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
            </TouchableOpacity>
          </View>

          {isSignup && (
            <>
              <Text style={[styles.label, { marginTop: 14 }]}>CONFIRM PASSWORD</Text>
              <TextInput
                testID="auth-confirm-password"
                value={confirm}
                onChangeText={setConfirm}
                placeholder="Re-enter your password"
                placeholderTextColor={C.muted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.input}
                editable={!submitting}
                onSubmitEditing={submit}
                returnKeyType="go"
              />
            </>
          )}

          <TouchableOpacity
            testID="auth-submit"
            style={[styles.submit, submitting && { opacity: 0.6 }, !isSignup && { marginTop: 18 }]}
            onPress={submit}
            disabled={submitting}
            activeOpacity={0.85}
          >
            {submitting
              ? <ActivityIndicator color={C.bg} />
              : <Text style={styles.submitText}>{isSignup ? 'Create account' : 'Log in'}</Text>}
          </TouchableOpacity>

          <TouchableOpacity testID="auth-switch-mode" onPress={() => switchMode(isSignup ? 'login' : 'signup')} style={styles.switchRow}>
            <Text style={styles.switchText}>
              {isSignup ? 'Already have an account? ' : "Don't have an account? "}
              <Text style={{ color: C.accent, fontWeight: '700' }}>{isSignup ? 'Log in' : 'Sign up'}</Text>
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>Secured by Supabase Auth</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthLoadingScreen() {
  return (
    <View style={[styles.root, styles.center]} testID="auth-loading">
      <View style={styles.logoIcon}><LucideIcon name="dna" size={22} color={C.onNavy} /></View>
      <Text style={[styles.logoText, { marginTop: 14 }]}>BioAnalyzer</Text>
      <ActivityIndicator color={C.accent} size="large" style={{ marginTop: 24 }} />
      <Text style={styles.loadingText}>Restoring your session…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20, paddingTop: 48, paddingBottom: 40 },
  brand: { alignItems: 'center', marginBottom: 22 },
  logoIcon: {
    width: 46, height: 46, borderRadius: 10, backgroundColor: C.navy,
    borderWidth: 1, borderColor: C.navyBorder, alignItems: 'center', justifyContent: 'center',
  },
  logoGlyph: { fontSize: 22, color: C.onNavy },
  logoText: { fontSize: 22, fontWeight: '700', color: C.white, letterSpacing: 0.4, marginTop: 10 },
  tagline: { fontSize: 10, color: C.muted, letterSpacing: 1.0, marginTop: 4, textAlign: 'center' },
  card: {
    width: '100%', maxWidth: 420, backgroundColor: C.surface, borderRadius: 8,
    borderWidth: 1, borderColor: C.border, padding: 24,
  },
  modeRow: {
    flexDirection: 'row', backgroundColor: C.inputBg, borderRadius: 6,
    borderWidth: 1, borderColor: C.border, padding: 3, marginBottom: 20,
  },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 4, alignItems: 'center' },
  modeBtnActive: { backgroundColor: C.accent },
  modeText: { fontSize: 13, fontWeight: '600', color: C.muted },
  modeTextActive: { color: C.onAccent, fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '700', color: C.white, marginBottom: 4 },
  subtitle: { fontSize: 13, color: C.muted, lineHeight: 19, marginBottom: 18 },
  banner: { borderWidth: 1, borderRadius: 6, padding: 12, marginBottom: 16 },
  bannerError: { backgroundColor: C.warnDim, borderColor: C.warn },
  bannerInfo: { backgroundColor: C.accentDim, borderColor: C.accent },
  bannerText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  resendBtn: { marginTop: 8, alignSelf: 'flex-start' },
  resendText: { fontSize: 12, color: C.accent2, fontWeight: '700', textDecorationLine: 'underline' },
  label: { fontSize: 11, color: C.muted, fontWeight: '600', letterSpacing: 0.8, marginBottom: 6 },
  input: {
    backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.border, borderRadius: 6,
    paddingHorizontal: 12, paddingVertical: 11, color: C.white, fontSize: 14, marginBottom: 14,
  },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  showBtn: {
    paddingHorizontal: 12, paddingVertical: 11, borderRadius: 6,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2,
  },
  showText: { fontSize: 12, color: C.text, fontWeight: '600' },
  submit: { backgroundColor: C.accent, borderRadius: 6, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  submitText: { color: C.onAccent, fontWeight: '700', fontSize: 15, letterSpacing: 0.3 },
  switchRow: { marginTop: 16, alignItems: 'center' },
  switchText: { fontSize: 12, color: C.text },
  footer: { fontSize: 11, color: C.muted, marginTop: 20, letterSpacing: 0.4 },
  loadingText: { color: C.muted, fontSize: 12, marginTop: 12, letterSpacing: 0.6 },
});
