import { Accelerometer, Pedometer } from 'expo-sensors';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { toLocalISODate } from '../utils/date';
import * as HealthStore from './healthStore';
import { workoutKcalOn } from './workoutLogService';

const STEPS_KEY = 'fitsera_steps_data';
const CALORIES_KEY = 'fitsera_calories_data';
const STEPS_GOAL_KEY = 'fitsera_steps_goal';

// Native health data lives in ./healthStore (Health Connect on Android, Apple Health on iOS).
// This file keeps the phone-sensor fallback for people who haven't connected a store.
const isExpoGo = Constants.executionEnvironment === 'storeClient' || Constants.appOwnership === 'expo';

export const HEALTH_NATIVE_UNAVAILABLE_MESSAGE =
  'Apple Health / Health Connect need a development build (not Expo Go). Using on-device step sensors when available.';

/** Clear user-facing status when native health APIs are unavailable. */
export function getHealthAvailabilityMessage() {
  return isExpoGo ? HEALTH_NATIVE_UNAVAILABLE_MESSAGE : '';
}

export function isNativeHealthAvailable() {
  return !isExpoGo;
}

// Initialize sensors (fallback method)
let accelerometerSubscription = null;
let pedometerSubscription = null;
let stepCount = 0;
let pedometerBaseline = 0;
let lastStepTime = Date.now();
let isTracking = false;

// Step detection threshold
const STEP_THRESHOLD = 0.3;
let lastAcceleration = { x: 0, y: 0, z: 0 };

/**
 * Historical step queries via Pedometer.getStepCountAsync are iOS-only.
 * Android throws: "Getting step count for date range is not supported".
 */
const getIosPedometerStepsToday = async () => {
  if (Platform.OS !== 'ios') return null;
  try {
    const available = await Pedometer.isAvailableAsync();
    if (!available) return null;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const result = await Pedometer.getStepCountAsync(startOfDay, new Date());
    return typeof result?.steps === 'number' ? result.steps : null;
  } catch (error) {
    console.log('[HealthService] iOS pedometer historical fetch failed:', error?.message || error);
    return null;
  }
};

export const startStepTracking = async () => {
  if (isTracking) return;

  try {
    // Load existing step count for today
    const today = toLocalISODate();
    const storedData = await AsyncStorage.getItem(STEPS_KEY);
    const stepsData = storedData ? JSON.parse(storedData) : {};
    stepCount = stepsData[today] || 0;

    // Prefer built-in pedometer sensor for fallback (device-native step source)
    const pedometerAvailable = await Pedometer.isAvailableAsync();
    if (pedometerAvailable) {
      // iOS can seed from midnight; Android only supports live watchStepCount.
      const iosSteps = await getIosPedometerStepsToday();
      if (iosSteps != null) {
        stepCount = Math.max(stepCount, iosSteps);
        await saveStepsForToday(stepCount);
      }

      pedometerBaseline = stepCount;
      pedometerSubscription = Pedometer.watchStepCount(({ steps }) => {
        // `steps` is cumulative since subscription start — add to today's baseline.
        stepCount = pedometerBaseline + (steps || 0);
        saveStepsForToday(stepCount);
      });

      isTracking = true;
      return;
    }

    // Legacy fallback: accelerometer estimate if pedometer isn't available
    Accelerometer.setUpdateInterval(100);
    
    accelerometerSubscription = Accelerometer.addListener(({ x, y, z }) => {
      const acceleration = Math.sqrt(x * x + y * y + z * z);
      const delta = acceleration - Math.sqrt(
        lastAcceleration.x * lastAcceleration.x +
        lastAcceleration.y * lastAcceleration.y +
        lastAcceleration.z * lastAcceleration.z
      );

      // Detect step (simple algorithm)
      if (Math.abs(delta) > STEP_THRESHOLD && Date.now() - lastStepTime > 300) {
        stepCount++;
        lastStepTime = Date.now();
        saveStepsForToday(stepCount);
      }

      lastAcceleration = { x, y, z };
    });

    isTracking = true;
  } catch (error) {
    console.error('Error starting step tracking:', error);
  }
};

export const stopStepTracking = () => {
  if (pedometerSubscription) {
    pedometerSubscription.remove();
    pedometerSubscription = null;
  }
  if (accelerometerSubscription) {
    accelerometerSubscription.remove();
    accelerometerSubscription = null;
  }
  isTracking = false;
};

const saveStepsForToday = async (steps) => {
  try {
    const today = toLocalISODate();
    const storedData = await AsyncStorage.getItem(STEPS_KEY);
    const stepsData = storedData ? JSON.parse(storedData) : {};
    stepsData[today] = steps;
    await AsyncStorage.setItem(STEPS_KEY, JSON.stringify(stepsData));
  } catch (error) {
    console.error('Error saving steps:', error);
  }
};

const AUTO_PROMPT_KEY = 'fitsera_health_auto_prompted';

/**
 * Returns true when steps come from the health store (Health Connect / Apple Health).
 * Both platforms show the permission sheet automatically on first launch. On Android we
 * only auto-ask once: Health Connect stops showing the sheet after repeated denials, so
 * later attempts go through the "Connect your watch" card / Settings instead.
 */
export const initializeHealthKit = async () => {
  try {
    if (await HealthStore.isConnected()) return true;
    if (Platform.OS === 'ios') return await HealthStore.connect();
    if (Platform.OS === 'android') {
      const { state } = await HealthStore.getStatus();
      if (state !== 'disconnected') return false; // not installed / needs update: card handles it
      if ((await AsyncStorage.getItem(AUTO_PROMPT_KEY)) === '1') return false;
      await AsyncStorage.setItem(AUTO_PROMPT_KEY, '1');
      return await HealthStore.connect();
    }
  } catch (error) {
    console.log('[HealthService] health store init failed:', error?.message);
  }
  return false;
};

export const getTodaySteps = async () => {
  try {
    // Store total is de-duplicated across the phone and any watch that syncs to it.
    const storeSteps = await HealthStore.getTodayStepsFromStore();
    if (storeSteps != null) {
      await saveStepsForToday(storeSteps);
      stepCount = storeSteps;
      return storeSteps;
    }

    // iOS: refresh from system pedometer history. Android: use live tracker + storage.
    const iosSteps = await getIosPedometerStepsToday();
    if (iosSteps != null) {
      await saveStepsForToday(iosSteps);
      stepCount = iosSteps;
      return iosSteps;
    }

    // Final fallback to local storage / in-memory tracker (Android + Expo Go)
    const today = toLocalISODate();
    const storedData = await AsyncStorage.getItem(STEPS_KEY);
    const stepsData = storedData ? JSON.parse(storedData) : {};
    return stepsData[today] || stepCount || 0;
  } catch (error) {
    console.error('Error getting today steps:', error);
    return stepCount || 0;
  }
};

export const getWeeklySteps = async () => {
  try {
    const storedData = await AsyncStorage.getItem(STEPS_KEY);
    const stepsData = storedData ? JSON.parse(storedData) : {};
    const weeklyData = {};
    
    // Get last 7 days
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateKey = toLocalISODate(date);
      weeklyData[dateKey] = stepsData[dateKey] || 0;
    }
    
    return weeklyData;
  } catch (error) {
    console.error('Error getting weekly steps:', error);
    return {};
  }
};

export const setStepsGoal = async (goal) => {
  try {
    await AsyncStorage.setItem(STEPS_GOAL_KEY, goal.toString());
    try {
      const { upsertPreferences } = require('../api/services/profileService');
      await upsertPreferences({ stepGoal: Math.round(Number(goal)) });
    } catch {
      /* offline: local value still applies */
    }
  } catch (error) {
    console.error('Error setting steps goal:', error);
  }
};

export const getStepsGoal = async () => {
  try {
    const goal = await AsyncStorage.getItem(STEPS_GOAL_KEY);
    return goal ? parseInt(goal, 10) : 10000; // Default 10,000 steps
  } catch (error) {
    console.error('Error getting steps goal:', error);
    return 10000;
  }
};

const CALORIE_BURN_GOAL_KEY = 'fitsera_calorie_burn_goal';

export const setCalorieBurnGoal = async (goal) => {
  try {
    await AsyncStorage.setItem(CALORIE_BURN_GOAL_KEY, String(goal));
  } catch (error) {
    console.error('Error setting calorie burn goal:', error);
  }
};

export const getCalorieBurnGoal = async () => {
  try {
    const goal = await AsyncStorage.getItem(CALORIE_BURN_GOAL_KEY);
    return goal ? parseInt(goal, 10) : 400;
  } catch (error) {
    console.error('Error getting calorie burn goal:', error);
    return 400;
  }
};

// Calculate calories burned based on steps and user profile
export const calculateCaloriesBurned = async (steps, profile) => {
  try {
    if (!steps || steps === 0) {
      return 0;
    }
    
    // Average calories per step varies by weight
    // Formula: calories per step = (weight in kg * 0.0005) + 0.02
    // This gives approximately 0.04-0.05 calories per step for average weight
    const weightKg = profile?.weightKg || 70;
    const caloriesPerStep = (weightKg * 0.0005) + 0.02;
    const totalCalories = steps * caloriesPerStep;
    
    console.log('[HealthService] Calories calculation:', {
      steps,
      weightKg,
      caloriesPerStep: caloriesPerStep.toFixed(4),
      totalCalories: Math.round(totalCalories),
    });
    
    return Math.round(totalCalories);
  } catch (error) {
    console.error('Error calculating calories:', error);
    // Fallback: ~0.04 calories per step (standard estimate)
    return Math.round(steps * 0.04);
  }
};

/**
 * Steps + logged gym workouts. When a watch measured the day too, take the larger of the two
 * so a workout the watch already counted isn't added twice.
 */
const combineBurn = (watchKcal, stepKcal, workoutKcal) => {
  const estimate = Math.round((stepKcal || 0) + (workoutKcal || 0));
  return watchKcal != null ? Math.max(watchKcal, estimate) : estimate;
};

export const getTodayCaloriesBurned = async (profile) => {
  try {
    const [{ activeKcal } = {}, steps, lifted] = await Promise.all([
      HealthStore.getTodayActivity().catch(() => ({})),
      getTodaySteps(),
      workoutKcalOn(toLocalISODate()).catch(() => 0),
    ]);
    return combineBurn(activeKcal, await calculateCaloriesBurned(steps, profile), lifted);
  } catch (error) {
    console.error('Error getting calories burned:', error);
    return 0;
  }
};

/**
 * Daily steps between two dates: [{ date, value | null }], oldest first.
 * From Health Connect / Apple Health when connected, else what the phone counted.
 */
export const getStepsRange = async (start, end) => {
  const keys = [];
  for (const d = new Date(start); d < end; d.setDate(d.getDate() + 1)) keys.push(toLocalISODate(d));
  let list = await HealthStore.getDailyMetric('steps', start, end).catch(() => null);
  if (!list) {
    const stored = JSON.parse((await AsyncStorage.getItem(STEPS_KEY).catch(() => null)) || '{}');
    list = keys.map((date) => ({ date, value: stored[date] || null }));
  }
  const today = toLocalISODate();
  if (keys.includes(today)) {
    const live = await getTodaySteps().catch(() => 0);
    list = list.map((x) => (x.date === today ? { ...x, value: Math.max(x.value || 0, live || 0) || null } : x));
  }
  return list;
};


/** { 'YYYY-MM-DD': steps } for the last `days` days, oldest first. */
export const getStepsHistory = async (days = 30) => {
  try {
    const fromStore = await HealthStore.getDailySteps(days).catch(() => null);
    if (fromStore) return fromStore;
    const storedData = await AsyncStorage.getItem(STEPS_KEY);
    const stepsData = storedData ? JSON.parse(storedData) : {};
    const out = {};
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const key = toLocalISODate(date);
      out[key] = stepsData[key] || 0;
    }
    return out;
  } catch (error) {
    console.error('Error getting steps history:', error);
    return {};
  }
};

/** Steps on a given 'YYYY-MM-DD' (today goes through the live tracker). */
export const getStepsForDate = async (iso) => {
  if (iso === toLocalISODate()) return getTodaySteps();
  try {
    const [y, m, d] = iso.split('-').map(Number);
    const fromStore = await HealthStore.getStepsForDay(new Date(y, m - 1, d, 12)).catch(() => null);
    if (fromStore != null) return fromStore;
    const stored = JSON.parse((await AsyncStorage.getItem(STEPS_KEY)) || '{}');
    return stored[iso] || 0;
  } catch {
    return 0;
  }
};

/** Calories burned on a given day: watch-measured when available, else estimated from steps. */
export const getCaloriesBurnedForDate = async (iso, profile, steps) => {
  if (iso === toLocalISODate()) return getTodayCaloriesBurned(profile);
  try {
    const [y, m, d] = iso.split('-').map(Number);
    const [{ activeKcal } = {}, lifted] = await Promise.all([
      HealthStore.getTodayActivity(new Date(y, m - 1, d, 12)).catch(() => ({})),
      workoutKcalOn(iso).catch(() => 0),
    ]);
    const stepKcal = await calculateCaloriesBurned(steps ?? (await getStepsForDate(iso)), profile);
    return combineBurn(activeKcal, stepKcal, lifted);
  } catch {
    return 0;
  }
};
