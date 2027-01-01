import { useState } from 'react';
import { TouchableOpacity, StyleSheet, Alert, Platform, ActivityIndicator } from 'react-native';
import { theme as C } from '../theme';
import { LucideIcon } from '../components/LucideIcon';
import { useAuth } from './AuthProvider';

/** Compact header button that signs the user out after confirmation. */
export function SignOutButton() {
  const { signOut, user } = useAuth();
  const [busy, setBusy] = useState(false);

  const doSignOut = async () => {
    setBusy(true);
    const { error } = await signOut();
    setBusy(false);
    if (error) {
      if (Platform.OS === 'web') window.alert(`Sign out failed\n\n${error.message}`);
      else Alert.alert('Sign out failed', error.message);
    }
    // On success, AuthGate returns to the login screen via onAuthStateChange.
  };

  const confirmSignOut = () => {
    const msg = user?.email ? `You are signed in as ${user.email}.` : 'Do you want to sign out?';
    if (Platform.OS === 'web') {
      if (window.confirm(`Sign out of BioAnalyzer?\n\n${msg}`)) doSignOut();
      return;
    }
    Alert.alert('Sign out of BioAnalyzer?', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: doSignOut },
    ]);
  };

  return (
    <TouchableOpacity
      testID="header-signout"
      accessibilityRole="button"
      accessibilityLabel="Sign out"
      style={styles.btn}
      onPress={confirmSignOut}
      disabled={busy}
      activeOpacity={0.8}
    >
      {busy ? <ActivityIndicator size="small" color={C.warn} /> : <LucideIcon name="logOut" size={16} color={C.navyText} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 32, height: 32, borderRadius: 6, borderWidth: 1, borderColor: C.navyBorder,
    backgroundColor: C.navySurface, alignItems: 'center', justifyContent: 'center',
  },
});
