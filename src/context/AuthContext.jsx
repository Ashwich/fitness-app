import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  login as loginRequest,
  me as meRequest,
  register as registerRequest,
  firebaseAuth as firebaseAuthRequest,
  devPhoneAuth as devPhoneAuthRequest,
  verifyPhoneCode as verifyPhoneCodeRequest,
  linkPhone as linkPhoneRequest,
} from '../api/services/authService';
import { retryGymLink } from '../api/services/attendanceService';
import { refreshSession, setAuthToken } from '../api/client';
import { deleteToken, getToken, saveToken } from '../storage/tokenStorage';
import { getReadableError } from '../utils/apiError';
import { fetchProfile } from '../api/services/profileService';
import { needsOnboarding as profileNeedsOnboarding } from '../utils/profileTargets';

const AuthContext = createContext(undefined);

const GYM_LINKED_KEY = 'fitsera_gym_linked';
const GYM_WELCOMED_KEY = 'fitsera_gym_welcomed';
const gymKeyOf = (gym) => String(gym?.id || gym?.gymId || gym?.name || 'gym');

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [initializing, setInitializing] = useState(true);
  // Unknown until the server says so: the Gym tab only appears for linked members.
  const [gymLinked, setGymLinkedState] = useState(false);
  // { gym } when a member was just matched to a gym that uses Fitsera → "linked" popup.
  const [gymWelcome, setGymWelcome] = useState(null);
  const [needsGymWait, setNeedsGymWait] = useState(false);
  const [needsGymChoice, setNeedsGymChoice] = useState(false);
  const [gymMatches, setGymMatches] = useState([]);
  const [needsPhoneLink, setNeedsPhoneLink] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const setGymLinked = useCallback((linked) => {
    setGymLinkedState(Boolean(linked));
    AsyncStorage.setItem(GYM_LINKED_KEY, linked ? '1' : '0').catch(() => {});
  }, []);

  /** Show the "your gym uses Fitsera" popup once per gym. */
  const announceGym = useCallback(async (linked, gym) => {
    if (!linked) return;
    try {
      const seen = await AsyncStorage.getItem(GYM_WELCOMED_KEY);
      if (seen === gymKeyOf(gym)) return;
    } catch {
      /* show it */
    }
    setGymWelcome({ gym: gym || null });
  }, []);

  const dismissGymWelcome = useCallback(() => {
    setGymWelcome((w) => {
      AsyncStorage.setItem(GYM_WELCOMED_KEY, gymKeyOf(w?.gym)).catch(() => {});
      return null;
    });
  }, []);

  /** New users (no body stats / goal yet) go through the setup flow first. */
  const checkOnboarding = useCallback(async () => {
    try {
      const profile = await fetchProfile();
      const needs = profileNeedsOnboarding(profile);
      setNeedsOnboarding(needs);
      return needs;
    } catch {
      // Network trouble must not lock people out; Today still shows "Finish setting up".
      setNeedsOnboarding(false);
      return false;
    }
  }, []);

  const persistToken = useCallback(async (value) => {
    setToken(value);
    setAuthToken(value);

    if (value) {
      await saveToken(value);
    } else {
      await deleteToken();
    }
  }, []);

  const normalizeUser = useCallback((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const id = raw.id || raw.userId || raw.user_id;
    if (!id) return { ...raw };
    return { ...raw, id, userId: id };
  }, []);

  const applySession = useCallback(
    async (response, { showGymWait = false, promptPhoneLink = false } = {}) => {
      const nextToken = response?.token || response?.accessToken;
      const userId = response?.userId || response?.user?.id || response?.user?.userId;

      if (!nextToken) {
        throw new Error('No token received from login');
      }

      // Decide on onboarding before the token flips the navigator to the app.
      setAuthToken(nextToken);
      await checkOnboarding();
      await persistToken(nextToken);

      if (response?.user) {
        setUser(normalizeUser(response.user));
      } else if (userId) {
        setUser({ id: userId, userId });
      }

      let hydrated = null;
      try {
        const meUser = await meRequest();
        hydrated = normalizeUser(meUser);
        if (hydrated?.id) {
          setUser(hydrated);
        }
      } catch (e) {
        if (__DEV__) {
          console.warn('[Auth] /me after login failed:', e?.message || e);
        }
      }

      const matches = Array.isArray(response?.gymMatches)
        ? response.gymMatches
        : Array.isArray(response?.matches)
          ? response.matches
          : [];
      const choice =
        Boolean(response?.needsGymChoice) ||
        (!response?.gymLinked && matches.length > 1);

      let isLinked =
        response && Object.prototype.hasOwnProperty.call(response, 'gymLinked')
          ? Boolean(response.gymLinked)
          : null;
      let linkedGym = response?.gym || null;
      if (isLinked === null) {
        // Older auth responses don't say — ask the gym service.
        try {
          const link = await retryGymLink();
          isLinked = Boolean(link?.linked);
          linkedGym = link?.gym || linkedGym;
        } catch {
          isLinked = false;
        }
      }

      const hasPhone = Boolean(
        hydrated?.phone || response?.phone || response?.user?.phone
      );

      const askPhone =
        Boolean(promptPhoneLink) &&
        (Boolean(response?.needsPhoneLink) || !hasPhone);

      setGymMatches(matches);
      setNeedsGymChoice(choice);
      setGymLinked(isLinked && !choice);
      setNeedsPhoneLink(askPhone);
      // No gym for this number: just carry on into the app — no waiting screen.
      setNeedsGymWait(false);
      announceGym(isLinked && !choice && !askPhone, linkedGym);

      return {
        token: nextToken,
        userId,
        gymLinked: isLinked && !choice,
        needsGymChoice: choice,
        needsPhoneLink: askPhone,
        gymMatches: matches,
        gym: response?.gym || null,
      };
    },
    [persistToken, normalizeUser, checkOnboarding, setGymLinked, announceGym],
  );

  const bootstrap = useCallback(async () => {
    try {
      const storedToken = await getToken();
      if (!storedToken) {
        setInitializing(false);
        return;
      }
      await persistToken(storedToken);
      // Renew the token on every launch so the session never runs out. Offline or a
      // server hiccup just keeps the current token — only "Log out" signs people out.
      try {
        const fresh = await refreshSession();
        if (fresh) setToken(fresh);
      } catch {
        /* keep the stored token */
      }
      // Last known gym state so the tab bar doesn't jump while /gym/link loads.
      const cachedGym = await AsyncStorage.getItem(GYM_LINKED_KEY).catch(() => null);
      setGymLinkedState(cachedGym === '1');
      await checkOnboarding();
      try {
        const meUser = await meRequest();
        const normalized = normalizeUser(meUser);
        if (normalized?.id) {
          setUser(normalized);
        }
      } catch (e) {
        if (__DEV__) {
          console.warn('[Auth] bootstrap /me failed:', e?.message || e);
        }
      }
      try {
        const link = await retryGymLink();
        const matches = Array.isArray(link?.matches) ? link.matches : [];
        const choice =
          Boolean(link?.needsGymChoice) || (!link?.linked && matches.length > 1);
        const linked = Boolean(link?.linked) && !choice;
        setGymMatches(matches);
        setNeedsGymChoice(choice);
        setGymLinked(linked);
        setNeedsGymWait(false);
        // Gym added this member since last time → tell them.
        if (linked && cachedGym !== '1') announceGym(true, link?.gym);
      } catch {
        // Keep the cached state
      }
    } catch (error) {
      // A storage or network error at launch must not sign anyone out: keep whatever
      // session we have and let the screens retry.
      if (__DEV__) console.warn('[Auth] bootstrap failed:', error?.message || error);
    } finally {
      setInitializing(false);
    }
  }, [persistToken, normalizeUser, checkOnboarding, setGymLinked, announceGym]);

  const updateUser = useCallback((userData) => {
    setUser(normalizeUser(userData));
  }, [normalizeUser]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const login = useCallback(
    async (payload) => {
      const response = await loginRequest(payload);
      if (__DEV__) {
        console.log('[Auth] Login response:', JSON.stringify(response, null, 2));
      }
      return applySession(response, { showGymWait: true });
    },
    [applySession],
  );

  const loginWithFirebase = useCallback(
    async (idToken, { fromGoogle = false } = {}) => {
      try {
        const response = await firebaseAuthRequest(idToken);
        const session = await applySession(response, {
          showGymWait: true,
          promptPhoneLink: fromGoogle,
        });
        return { success: true, ...session };
      } catch (error) {
        console.error('[Auth] Firebase login error:', error);
        return { success: false, error: getReadableError(error) };
      }
    },
    [applySession],
  );

  /** Phone sign-in: the SMS code our server sent (MSG91) is checked there, then signs in. */
  const loginWithPhoneCode = useCallback(
    async (phone, otp) => {
      try {
        const response = await verifyPhoneCodeRequest(phone, otp);
        const session = await applySession(response, { showGymWait: true });
        return { success: true, ...session };
      } catch (error) {
        const data = error?.response?.data || {};
        return { success: false, error: getReadableError(error), code: data.code || null };
      }
    },
    [applySession],
  );

  /** Expo Go / tunnel: phone only, no OTP */
  const loginWithDevPhone = useCallback(
    async (phone) => {
      try {
        const response = await devPhoneAuthRequest(phone);
        const session = await applySession(response, { showGymWait: true });
        return { success: true, ...session };
      } catch (error) {
        console.error('[Auth] Dev phone login error:', error);
        return { success: false, error: getReadableError(error) };
      }
    },
    [applySession],
  );

  const linkPhoneForGym = useCallback(
    async (phone, { phoneToken, idToken, merge } = {}) => {
      try {
        const result = await linkPhoneRequest(phone, { phoneToken, idToken, merge });
        setUser((prev) => (prev ? { ...prev, phone: result?.phone || phone } : prev));

        const matches = Array.isArray(result?.gymMatches) ? result.gymMatches : [];
        const choice =
          Boolean(result?.needsGymChoice) || (!result?.gymLinked && matches.length > 1);
        setGymMatches(matches);
        setNeedsGymChoice(choice);
        setGymLinked(Boolean(result?.gymLinked) && !choice);
        setNeedsGymWait(false);
        announceGym(Boolean(result?.gymLinked) && !choice, result?.gym);

        try {
          const meUser = await meRequest();
          const normalized = normalizeUser(meUser);
          if (normalized?.id) setUser(normalized);
        } catch {
          /* non-fatal */
        }
        // A merged account may bring a finished profile with it.
        if (result?.merged) await checkOnboarding();

        return { success: true, ...result };
      } catch (error) {
        const data = error?.response?.data || {};
        return {
          success: false,
          error: getReadableError(error),
          code: data.code || null,
          details: data.details || null,
        };
      }
    },
    [normalizeUser, checkOnboarding, setGymLinked, announceGym],
  );

  /** Called by LinkPhoneScreen after its "verified" transition has played. */
  const finishPhoneLink = useCallback(() => {
    setNeedsPhoneLink(false);
  }, []);

  const skipPhoneLink = useCallback(() => {
    setNeedsPhoneLink(false);
    setNeedsGymWait(false);
  }, []);

  const register = useCallback(
    async (payload) => {
      const response = await registerRequest(payload);
      return applySession(response, { showGymWait: true });
    },
    [applySession],
  );

  const refreshUser = useCallback(async () => {
    if (!token) {
      return;
    }
    const updatedUser = await meRequest();
    setUser(normalizeUser(updatedUser));
  }, [token, normalizeUser]);

  const refreshGymLink = useCallback(async () => {
    const result = await retryGymLink();
    const matches = Array.isArray(result?.matches) ? result.matches : [];
    const choice = Boolean(result?.needsGymChoice) || (!result?.linked && matches.length > 1);
    const linked = Boolean(result?.linked) && !choice;
    setGymMatches(matches);
    setNeedsGymChoice(choice);
    setGymLinked(linked);
    if (linked) {
      setNeedsGymWait(false);
      announceGym(true, result?.gym);
    }
    return result;
  }, [setGymLinked, announceGym]);

  const completeGymChoice = useCallback((result) => {
    setNeedsGymChoice(false);
    setGymMatches([]);
    setGymLinked(Boolean(result?.linked));
    setNeedsGymWait(false);
    announceGym(Boolean(result?.linked), result?.gym);
  }, [setGymLinked, announceGym]);

  const dismissGymWait = useCallback(() => {
    setNeedsGymWait(false);
  }, []);

  const completeOnboarding = useCallback(() => {
    setNeedsOnboarding(false);
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    setNeedsOnboarding(false);
    setGymLinked(false);
    setGymWelcome(null);
    setNeedsGymWait(false);
    setNeedsGymChoice(false);
    setNeedsPhoneLink(false);
    setGymMatches([]);
    await persistToken(null);
  }, [persistToken, setGymLinked]);

  const value = useMemo(
    () => ({
      user,
      token,
      initializing,
      gymLinked,
      needsGymWait,
      needsGymChoice,
      needsPhoneLink,
      needsOnboarding,
      completeOnboarding,
      gymMatches,
      login,
      loginWithFirebase,
      loginWithPhoneCode,
      loginWithDevPhone,
      linkPhoneForGym,
      finishPhoneLink,
      skipPhoneLink,
      gymWelcome,
      dismissGymWelcome,
      register,
      logout,
      refreshUser,
      refreshGymLink,
      completeGymChoice,
      dismissGymWait,
      setGymLinked,
      updateUser,
    }),
    [
      initializing,
      login,
      loginWithFirebase,
      loginWithPhoneCode,
      loginWithDevPhone,
      linkPhoneForGym,
      finishPhoneLink,
      skipPhoneLink,
      gymWelcome,
      dismissGymWelcome,
      setGymLinked,
      logout,
      refreshUser,
      refreshGymLink,
      completeGymChoice,
      dismissGymWait,
      register,
      token,
      user,
      updateUser,
      gymLinked,
      needsGymWait,
      needsGymChoice,
      needsPhoneLink,
      needsOnboarding,
      completeOnboarding,
      gymMatches,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
