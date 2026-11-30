import AsyncStorage from '@react-native-async-storage/async-storage';
import { getReminderPrefs, hasPermission, remindersChanged, updateReminderPrefs } from './notificationService';
import { toLocalISODate } from '../utils/date';

const WATER_GOAL_KEY = 'fitsera_water_goal';
const WATER_DATA_KEY = 'fitsera_water_data';

export const getWaterGoal = async () => {
  try {
    // Prefer server preference when available
    try {
      const { fetchPreferences } = require('../api/services/profileService');
      const prefs = await fetchPreferences();
      if (prefs?.waterGoalMl) {
        const liters = prefs.waterGoalMl / 1000;
        await AsyncStorage.setItem(WATER_GOAL_KEY, String(liters));
        return liters;
      }
    } catch {
      /* offline / unauthenticated */
    }
    const goal = await AsyncStorage.getItem(WATER_GOAL_KEY);
    return goal ? parseFloat(goal) : 3.0;
  } catch (error) {
    console.error('Error getting water goal:', error);
    return 3.0;
  }
};

export const setWaterGoal = async (goalInLiters) => {
  try {
    await AsyncStorage.setItem(WATER_GOAL_KEY, goalInLiters.toString());
    refreshBottle();
    try {
      const { upsertPreferences } = require('../api/services/profileService');
      await upsertPreferences({ waterGoalMl: Math.round(Number(goalInLiters) * 1000) });
    } catch {
      /* ignore server sync failure */
    }
  } catch (error) {
    console.error('Error setting water goal:', error);
  }
};

export const addWaterIntake = async (amountInLiters) => {
  try {
    const today = toLocalISODate();
    const storedData = await AsyncStorage.getItem(WATER_DATA_KEY);
    const waterData = storedData ? JSON.parse(storedData) : {};

    if (!waterData[today]) {
      waterData[today] = 0;
    }

    waterData[today] += amountInLiters;
    await AsyncStorage.setItem(WATER_DATA_KEY, JSON.stringify(waterData));
    remindersChanged(); // goal met → no more water reminders today
    refreshBottle();

    return waterData[today];
  } catch (error) {
    console.error('Error adding water intake:', error);
    throw error;
  }
};

/** The bottle outside the app (notification / lock screen) follows every change. */
function refreshBottle() {
  try {
    require('./waterLive').syncWaterLive();
  } catch {
    // Older build without the bottle.
  }
}

/** Add litres to a given 'YYYY-MM-DD' (glasses logged from the notification / lock screen). */
export const addWaterForDate = async (iso, amountInLiters) => {
  const waterData = JSON.parse((await AsyncStorage.getItem(WATER_DATA_KEY).catch(() => null)) || '{}');
  waterData[iso] = Math.max(0, (waterData[iso] || 0) + amountInLiters);
  await AsyncStorage.setItem(WATER_DATA_KEY, JSON.stringify(waterData));
  return waterData[iso];
};

export const getTodayWaterIntake = async () => {
  try {
    const today = toLocalISODate();
    const storedData = await AsyncStorage.getItem(WATER_DATA_KEY);
    const waterData = storedData ? JSON.parse(storedData) : {};
    return waterData[today] || 0;
  } catch (error) {
    console.error('Error getting today water intake:', error);
    return 0;
  }
};

/** Litres logged on a given 'YYYY-MM-DD'. */
export const getWaterIntakeForDate = async (iso) => {
  try {
    const waterData = JSON.parse((await AsyncStorage.getItem(WATER_DATA_KEY)) || '{}');
    return waterData[iso] || 0;
  } catch {
    return 0;
  }
};

export const getWeeklyWaterIntake = async () => {
  try {
    const storedData = await AsyncStorage.getItem(WATER_DATA_KEY);
    const waterData = storedData ? JSON.parse(storedData) : {};
    const weeklyData = {};

    // Get last 7 days
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateKey = toLocalISODate(date);
      weeklyData[dateKey] = waterData[dateKey] || 0;
    }

    return weeklyData;
  } catch (error) {
    console.error('Error getting weekly water intake:', error);
    return {};
  }
};

/** Water reminders live in notificationService alongside meal and workout reminders. */
export const setupWaterReminders = async (enabled, intervalHours) => {
  try {
    const patch = enabled ? { enabled: true, water: true } : { water: false };
    if (enabled && intervalHours) patch.waterEveryHours = intervalHours;
    await updateReminderPrefs(patch);
  } catch (error) {
    console.error('Error setting up water reminders:', error);
  }
};

export const areRemindersEnabled = async () => {
  try {
    const prefs = await getReminderPrefs();
    return prefs.enabled && prefs.water && (await hasPermission());
  } catch {
    return false;
  }
};
