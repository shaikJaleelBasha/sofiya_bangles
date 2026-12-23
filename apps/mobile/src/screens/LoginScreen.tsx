import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';

type AccountRole = 'customer' | 'seller' | 'admin';

const ROLES: Array<{ id: AccountRole; label: string; helper: string }> = [
  {
    id: 'customer',
    label: 'Customer',
    helper: 'Save bangles to your wishlist and send store enquiries.',
  },
  {
    id: 'seller',
    label: 'Seller',
    helper: 'Manage your boutique catalogue, sizes, and sales.',
  },
  {
    id: 'admin',
    label: 'Admin',
    helper: 'Oversee verified stores, analytics, and logs.',
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [role, setRole] = useState<AccountRole>('customer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const activeRole = ROLES.find(item => item.id === role) ?? ROLES[0];

  const handleSubmit = async () => {
    setError(null);
    setStatusMessage(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const apiBaseUrl =
        Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://127.0.0.1:5000';
      const response = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.success) {
        setError(
          payload?.error?.message ||
            'Invalid credentials. Please check your email and password.',
        );
        return;
      }

      setStatusMessage(`Signed in as ${trimmedEmail} (${payload.data?.user?.role ?? role}).`);
      setPassword('');
    } catch {
      setError(
        'Could not reach the Sofiya Bangles API. Start the backend server and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, 24) + 16,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
        keyboardShouldPersistTaps="handled">
        <View style={styles.brandBlock}>
          <View style={styles.logoCircle}>
            <View style={styles.bangleRose} />
            <View style={styles.bangleGold} />
          </View>
          <Text style={styles.brandTitle}>Sofiya Bangles</Text>
          <Text style={styles.brandSubtitle}>FINE JEWELLERY BOUTIQUE</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.eyebrow}>MEMBER ACCESS</Text>
          <Text style={styles.heading}>Welcome back</Text>
          <Text style={styles.helperText}>{activeRole.helper}</Text>

          <View style={styles.roleBar} accessibilityRole="tablist">
            {ROLES.map(item => {
              const selected = item.id === role;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setRole(item.id)}
                  style={[styles.roleTab, selected && styles.roleTabActive]}>
                  <Text
                    style={[
                      styles.roleTabText,
                      selected && styles.roleTabTextActive,
                    ]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {error ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {statusMessage ? (
            <View style={styles.successBanner}>
              <Text style={styles.successText}>{statusMessage}</Text>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email address</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={theme.colors.text.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              style={styles.input}
            />
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, styles.noMarginBottom]}>Password</Text>
              <Pressable
                onPress={() => setShowPassword(prev => !prev)}
                hitSlop={8}>
                <Text style={[styles.toggleText, styles.noMarginBottom]}>
                  {showPassword ? 'Hide' : 'Show'}
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor={theme.colors.text.muted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          <Pressable
            onPress={handleSubmit}
            disabled={isSubmitting}
            style={({ pressed }) => [
              styles.submitButton,
              pressed && !isSubmitting && styles.submitButtonPressed,
              isSubmitting && styles.submitButtonDisabled,
            ]}>
            {isSubmitting ? (
              <ActivityIndicator color={theme.colors.text.inverse} />
            ) : (
              <Text style={styles.submitButtonText}>
                Sign in as {activeRole.label}
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: theme.colors.surface.canvas,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: theme.colors.surface.canvas,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.primary[50],
    borderWidth: 1,
    borderColor: theme.colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  bangleRose: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2.2,
    borderColor: theme.colors.primary[500],
    transform: [{ translateX: -5 }],
  },
  bangleGold: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.8,
    borderColor: theme.colors.accent.gold,
    transform: [{ translateX: 6 }],
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: theme.colors.primary[900],
    letterSpacing: -0.4,
  },
  brandSubtitle: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.text.muted,
    letterSpacing: 1.8,
  },
  card: {
    backgroundColor: theme.colors.surface.card,
    borderRadius: theme.radii.xl,
    borderWidth: 1,
    borderColor: theme.colors.border.subtle,
    padding: 24,
    shadowColor: theme.colors.primary[900],
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary[600],
    letterSpacing: 1.6,
    marginBottom: 6,
  },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: theme.colors.primary[900],
  },
  helperText: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.text.secondary,
  },
  roleBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.primary[50],
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border.subtle,
    padding: 4,
    marginTop: 18,
    marginBottom: 18,
    gap: 4,
  },
  roleTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: theme.radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTabActive: {
    backgroundColor: theme.colors.surface.bg,
    borderWidth: 1,
    borderColor: theme.colors.primary[100],
  },
  roleTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text.secondary,
  },
  roleTabTextActive: {
    color: theme.colors.primary[700],
  },
  errorBanner: {
    backgroundColor: theme.colors.status.dangerBg,
    borderColor: theme.colors.status.dangerBorder,
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    color: theme.colors.status.dangerText,
    lineHeight: 18,
  },
  successBanner: {
    backgroundColor: theme.colors.status.successBg,
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: 12,
    marginBottom: 16,
  },
  successText: {
    fontSize: 13,
    color: theme.colors.status.successText,
    lineHeight: 18,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text.primary,
    marginBottom: 6,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.primary[600],
    marginBottom: 6,
  },
  noMarginBottom: {
    marginBottom: 0,
  },
  input: {
    minHeight: theme.spacing.touchTarget + 4,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    backgroundColor: theme.colors.surface.bg,
    paddingHorizontal: 14,
    fontSize: 15,
    color: theme.colors.text.primary,
  },
  submitButton: {
    marginTop: 6,
    minHeight: theme.spacing.touchTarget + 4,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.primary[500],
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.primary[500],
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  submitButtonPressed: {
    backgroundColor: theme.colors.primary[600],
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    color: theme.colors.text.inverse,
    fontSize: 15,
    fontWeight: '700',
  },
});
