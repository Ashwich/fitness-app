import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import { toLocalISODate } from '../utils/date';

/**
 * The day the app is showing. Home sets it (date button or swipe); Eat and the food
 * diary follow it. Never later than today, never earlier than when the account was made.
 */
const SelectedDayContext = createContext(null);

const noon = (d = new Date()) => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  return x;
};

export function SelectedDayProvider({ children }) {
  const { user } = useAuth();
  const [day, setDayState] = useState(() => noon());
  const lastActive = useRef(Date.now());

  const minDay = useMemo(() => {
    const created = user?.createdAt ? new Date(user.createdAt) : null;
    if (created && !Number.isNaN(created.getTime())) return noon(created);
    const d = noon();
    d.setFullYear(d.getFullYear() - 2);
    return d;
  }, [user?.createdAt]);

  const clamp = useCallback(
    (d) => {
      const today = noon();
      const x = noon(d);
      if (x > today) return today;
      if (x < minDay) return minDay;
      return x;
    },
    [minDay],
  );

  const setDay = useCallback((d) => setDayState(clamp(d)), [clamp]);
  const shiftDay = useCallback(
    (n) =>
      setDayState((cur) => {
        const x = new Date(cur);
        x.setDate(x.getDate() + n);
        return clamp(x);
      }),
    [clamp],
  );

  // Back to today when the app returns after a while (e.g. the next morning).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        if (Date.now() - lastActive.current > 30 * 60000) setDayState(noon());
      } else {
        lastActive.current = Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  const value = useMemo(() => {
    const iso = toLocalISODate(day);
    const todayIso = toLocalISODate(new Date());
    return {
      day,
      iso,
      isToday: iso === todayIso,
      canGoBack: noon(day) > minDay,
      canGoForward: iso < todayIso,
      minDay,
      setDay,
      shiftDay,
      goToday: () => setDayState(noon()),
    };
  }, [day, minDay, setDay, shiftDay]);

  return <SelectedDayContext.Provider value={value}>{children}</SelectedDayContext.Provider>;
}

/** Falls back to "today" when used outside the provider. */
export function useSelectedDay() {
  const ctx = useContext(SelectedDayContext);
  if (ctx) return ctx;
  const d = noon();
  return {
    day: d,
    iso: toLocalISODate(d),
    isToday: true,
    canGoBack: false,
    canGoForward: false,
    minDay: d,
    setDay: () => {},
    shiftDay: () => {},
    goToday: () => {},
  };
}

/** "Today", "Yesterday" or "Mon, 17 Nov". */
export function dayTitle(day) {
  const iso = toLocalISODate(day);
  const t = new Date();
  if (iso === toLocalISODate(t)) return 'Today';
  t.setDate(t.getDate() - 1);
  if (iso === toLocalISODate(t)) return 'Yesterday';
  return day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
