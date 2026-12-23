import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../../context/AuthContext';
import {
  isAppleSignInAvailable,
  isFirebaseNativeReady,
  signInWithApple,
  signInWithGoogle,
  normalizePhoneToE164,
  formatFirebaseAuthError,
} from '../../services/firebaseAuthService';
import { sendPhoneCode } from '../../api/services/authService';
import { getReadableError } from '../../utils/apiError';
import { Button, ErrorBox, Heading, Screen, TopBar, Txt } from '../ui';
import { colors, FONT_FAMILY } from '../../theme/opengym';

// Sign in with Apple's button (iPhone / iPad only; not in Expo Go).
let AppleButton = null;
if (Platform.OS === 'ios') {
  try {
    AppleButton = require('expo-apple-authentication');
  } catch {
    AppleButton = null;
  }
}

const GoogleG = () => (
  <Svg width={20} height={20} viewBox="0 0 48 48">
    <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </Svg>
);

const pretty = (e164) => (e164 ? e164.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2') : '');
const isFullNumber = (t) => {
  const d = t.replace(/\D/g, '');
  return d.length === 10 || (d.length === 12 && d.startsWith('91'));
};

const RESEND_SEC = 30;

/**
 * The whole sign-in flow: choose → phone → code. Phone: our server texts a code (MSG91)
 * and checks it, so it works the same on Android, iPhone and Expo Go. Google: Firebase,
 * on a native build. One account per person: the server matches the phone or email to an
 * existing account before creating a new one.
 */
export default function FirebaseAuthButtons({ onExit }) {
  const { loginWithFirebase, loginWithPhoneCode } = useAuth();
  const [step, setStep] = useState('choose'); // choose | phone | code
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [codeLength, setCodeLength] = useState(6);
  const [loading, setLoading] = useState(null); // 'google' | 'phone' | 'code' | 'resend'
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0); // seconds until "Resend code" works
  const [appleOk, setAppleOk] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'ios') isAppleSignInAvailable().then(setAppleOk);
  }, []);

  const firebaseReady = isFirebaseNativeReady();
  const sendingRef = useRef(false);
  const verifyingRef = useRef(false);
  const sendRef = useRef(null);
  const verifyRef = useRef(null);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const go = (next) => {
    setError('');
    setStep(next);
  };

  const sendCode = async (typed, { resend = false } = {}) => {
    if (sendingRef.current) return;
    const e164 = normalizePhoneToE164(typeof typed === 'string' ? typed : phone);
    if (!e164) {
      setError('Enter a 10-digit mobile number');
      return;
    }
    sendingRef.current = true;
    setLoading(resend ? 'resend' : 'phone');
    setError('');
    try {
      const sent = await sendPhoneCode(e164, { resend });
      setCodeLength(Number(sent?.length) || 6);
      setOtp('');
      setWait(RESEND_SEC);
      setStep('code');
    } catch (err) {
      setError(getReadableError(err));
      // Already sent one moments ago: the code screen is where to go.
      if (err?.response?.data?.code === 'OTP_TOO_SOON' && !resend) setStep('code');
    } finally {
      sendingRef.current = false;
      setLoading(null);
    }
  };

  const verify = async (typed) => {
    const code = typeof typed === 'string' ? typed : otp;
    if (code.length < codeLength || verifyingRef.current) return;
    verifyingRef.current = true;
    setLoading('code');
    setError('');
    try {
      const result = await loginWithPhoneCode(normalizePhoneToE164(phone), code);
      if (!result.success) {
        setError(result.error || 'Could not sign in');
        if (result.code === 'OTP_INVALID' || result.code === 'OTP_EXPIRED') setOtp('');
      }
    } finally {
      verifyingRef.current = false;
      setLoading(null);
    }
  };

  sendRef.current = sendCode;
  verifyRef.current = verify;

  const google = async () => {
    setLoading('google');
    setError('');
    try {
      if (!firebaseReady) {
        setError('Google sign-in needs the installed app, not Expo Go.');
        return;
      }
      const { idToken } = await signInWithGoogle();
      const result = await loginWithFirebase(idToken, { fromGoogle: true });
      if (!result.success) setError(result.error || 'Could not sign in');
    } catch (err) {
      setError(formatFirebaseAuthError(err) || getReadableError(err));
    } finally {
      setLoading(null);
    }
  };

  // Sign in with Apple: name and email only, and the email can be kept private.
  const apple = async () => {
    setLoading('apple');
    setError('');
    try {
      if (!firebaseReady) {
        setError('Sign in with Apple needs the installed app.');
        return;
      }
      const { idToken } = await signInWithApple();
      // Like Google, it then offers to link a phone number (optional, "Skip for now").
      const result = await loginWithFirebase(idToken, { fromGoogle: true });
      if (!result.success) setError(result.error || 'Could not sign in');
    } catch (err) {
      // Closing Apple's sheet isn't an error.
      if (err?.code !== 'ERR_REQUEST_CANCELED' && err?.code !== 'ERR_CANCELED') {
        setError(formatFirebaseAuthError(err) || getReadableError(err));
      }
    } finally {
      setLoading(null);
    }
  };

  const back = step === 'choose' ? onExit : () => go(step === 'code' ? 'phone' : 'choose');

  return (
    <Screen header={<TopBar onBack={back} />}>
      {step === 'choose' ? (
        <>
          <Heading title="Sign in" subtitle="New or returning — it's the same step." />
          <View style={styles.stack}>
            {appleOk && AppleButton ? (
              loading === 'apple' ? (
                <View style={styles.appleBtn}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              ) : (
                // Apple's own button (App Review expects it to look like this).
                <AppleButton.AppleAuthenticationButton
                  buttonType={AppleButton.AppleAuthenticationButtonType.SIGN_IN}
                  buttonStyle={AppleButton.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={18}
                  style={styles.appleNative}
                  onPress={() => !loading && apple()}
                />
              )
            ) : null}
            <Button title="Continue with phone" onPress={() => go('phone')} />
            <Pressable
              onPress={google}
              disabled={!!loading}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              style={({ pressed }) => [styles.googleBtn, pressed && { opacity: 0.85 }]}
            >
              {loading === 'google' ? (
                <ActivityIndicator color={colors.label} />
              ) : (
                <>
                  <GoogleG />
                  <Txt style={styles.googleText}>Continue with Google</Txt>
                </>
              )}
            </Pressable>
          </View>
        </>
      ) : null}

      {step === 'phone' ? (
        <>
          <Heading title="Your number" subtitle="We'll text you a code." />
          <View style={styles.phoneField}>
            <Txt style={styles.prefix}>+91</Txt>
            <View style={styles.divider} />
            <TextInput
              style={styles.phoneInput}
              placeholder="98765 43210"
              placeholderTextColor={colors.label3}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              value={phone}
              maxLength={14}
              autoFocus
              returnKeyType="send"
              onSubmitEditing={() => sendCode()}
              onChangeText={(t) => {
                setPhone(t);
                // phone-pad has no return key on iOS: send as soon as a full number is in.
                if (!loading && isFullNumber(t)) setTimeout(() => sendRef.current?.(t), 0);
              }}
              accessibilityLabel="Phone number"
            />
          </View>
          <Button
            title="Send code"
            loading={loading === 'phone'}
            disabled={!isFullNumber(phone)}
            onPress={() => sendCode()}
          />
        </>
      ) : null}

      {step === 'code' ? (
        <>
          <Heading title="Enter the code" subtitle={`Sent by SMS to ${pretty(normalizePhoneToE164(phone))}`} />
          <TextInput
            style={styles.codeInput}
            placeholder={'•'.repeat(codeLength)}
            placeholderTextColor={colors.label4}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            value={otp}
            maxLength={codeLength}
            autoFocus
            onChangeText={(t) => {
              const c = t.replace(/\D/g, '').slice(0, codeLength);
              setOtp(c);
              if (c.length === codeLength && !loading) setTimeout(() => verifyRef.current?.(c), 0);
            }}
            accessibilityLabel={`${codeLength}-digit code`}
          />
          <Button
            title="Verify"
            loading={loading === 'code'}
            disabled={otp.length < codeLength}
            onPress={() => verify()}
          />
          <Button
            title={wait > 0 ? `Resend code in ${wait} s` : 'Resend code'}
            variant="ghost"
            height={44}
            loading={loading === 'resend'}
            disabled={!!loading || wait > 0}
            onPress={() => sendCode(undefined, { resend: true })}
          />
          <Button title="Change number" variant="ghost" height={44} disabled={!!loading} onPress={() => go('phone')} />
        </>
      ) : null}

      <ErrorBox message={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  googleBtn: {
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleText: { fontSize: 16, fontWeight: '600' },
  appleBtn: {
    height: 56,
    borderRadius: 18,
    backgroundColor: '#000000',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  appleNative: { height: 56, width: '100%' },
  phoneField: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    gap: 12,
  },
  prefix: { fontSize: 18, fontWeight: '600' },
  divider: { width: 1, height: 24, backgroundColor: colors.sep },
  phoneInput: { flex: 1, height: 64, fontSize: 20, fontFamily: FONT_FAMILY, color: colors.label, letterSpacing: 0.5 },
  codeInput: {
    height: 72,
    borderRadius: 18,
    backgroundColor: colors.surface,
    textAlign: 'center',
    fontSize: 30,
    letterSpacing: 12,
    fontFamily: FONT_FAMILY,
    fontWeight: '600',
    color: colors.label,
  },
});
