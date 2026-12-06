import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Heading,
  Icon,
  ListCard,
  ListRow,
  Screen,
  Section,
  Segmented,
  Switch,
  TopBar,
  Txt,
} from '../../components/ui';
import { colors } from '../../theme/opengym';
import { useAuth } from '../../context/AuthContext';
import { fetchProfile } from '../../api/services/profileService';
import { deleteAccount } from '../../api/services/authService';
import { getStepsGoal } from '../../services/healthService';
import { STORE_NAME } from '../../services/healthStore';
import { TimeSheet, timeLabel } from '../../components/ui/DateField';
import { getWaterGoal } from '../../services/waterIntakeService';
import { syncWaterLive, waterLiveSupported } from '../../services/waterLive';
import {
  getReminderPrefs,
  hasPermission,
  updateReminderPrefs,
  WATER_INTERVALS,
  openPopupSettings,
} from '../../services/notificationService';
import { formatWeight, setUnits, useUnits } from '../../services/unitsService';
import { calorieGoalsOf, fmt, goalLabel, primaryGoalOf } from '../../utils/profileTargets';
import { getReadableError } from '../../utils/apiError';
import { rateApp } from '../../services/rateApp';
import { checkForUpdate, currentVersion, openUpdate } from '../../services/appUpdate';
import { adPrivacyChoicesNeeded, showAdPrivacyChoices } from '../../components/ads/AdBanner';

async function checkUpdates() {
  try {
    const u = await checkForUpdate({ ignoreSnooze: true });
    if (!u) {
      Alert.alert('You are up to date', 'You have the latest version of Fitsera.');
      return;
    }
    Alert.alert('New version available', u.notes || 'Update for the latest features and fixes.', [
      { text: 'Later', style: 'cancel' },
      { text: 'Update', onPress: () => openUpdate(u.url) },
    ]);
  } catch {
    Alert.alert('Could not check', 'Please check your internet and try again.');
  }
}

export default function SettingsScreen({ navigation }) {
  const { logout, user } = useAuth();
  const units = useUnits();
  const [profile, setProfile] = useState(null);
  const [steps, setSteps] = useState(null);
  const [water, setWater] = useState(null);
  const [notif, setNotif] = useState(false);
  const [rem, setRem] = useState(null); // reminder prefs
  const [pickWorkoutTime, setPickWorkoutTime] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // EEA / UK users can change their ad consent here (required by AdMob for them).
  const [adChoices, setAdChoices] = useState(false);

  useFocusEffect(
    useCallback(() => {
      adPrivacyChoicesNeeded().then(setAdChoices).catch(() => {});
      (async () => {
        const [p, s, w, n] = await Promise.all([
          fetchProfile().catch(() => null),
          getStepsGoal().catch(() => null),
          getWaterGoal().catch(() => null),
          Promise.all([getReminderPrefs(), hasPermission()]).catch(() => [null, false]),
        ]);
        setProfile(p);
        setSteps(s);
        setWater(w);
        const [prefs, granted] = n;
        setRem(prefs);
        setNotif(Boolean(prefs?.enabled && granted));
      })();
    }, []),
  );

  const notifOff = () =>
    Alert.alert('Notifications are off', 'Allow notifications for Fitsera in your phone settings.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => Linking.openSettings() },
    ]);

  const toggleNotif = async (on) => {
    setNotif(on);
    const { granted } = await updateReminderPrefs({ enabled: on });
    setRem(await getReminderPrefs());
    if (on && !granted) {
      setNotif(false);
      notifOff();
    }
  };

  const toggleReminder = async (key, on) => {
    setRem((r) => ({ ...r, [key]: on }));
    const { granted } = await updateReminderPrefs({ [key]: on });
    if (on && !granted) notifOff();
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your Fitsera account, profile, food diary and plans. Your gym keeps its own membership records. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount();
              await logout();
            } catch (e) {
              setDeleting(false);
              Alert.alert('Could not delete account', getReadableError(e));
            }
          },
        },
      ],
    );

  const kcal = calorieGoalsOf(profile).calories;
  const goal = goalLabel(primaryGoalOf(profile));
  const female = String(profile?.gender || '').toLowerCase() === 'female';

  const metrics = [
    ['Personal details', 'Name, birthday, location', '', () => navigation.navigate('PersonalDetails')],
    ['Body', 'Height, weight, BMI', profile?.weightKg ? formatWeight(Number(profile.weightKg), units) : '', () => navigation.navigate('BodyEdit')],
    ['Fitness plan', 'Goal, activity, routine', goal ? goal.split(' ').pop().replace(/^\w/, (c) => c.toUpperCase()) : '', () => navigation.navigate('PlanEdit')],
    ['Nutrition', 'Calories and macros', kcal ? `${fmt(kcal)} kcal` : '', () => navigation.navigate('CalorieGoalsScreen', { userProfile: profile, isEditing: true, editMode: true })],
    ['Water', 'Daily hydration goal', water ? `${Math.round(water * 100) / 100} L` : '', () => navigation.navigate('Hydration')],
    ['Steps', 'Daily movement goal', steps ? fmt(steps) : '', () => navigation.navigate('Activity')],
  ];
  if (female) {
    metrics.push(['Cycle tracking', 'Period and cycle length', '', () => navigation.navigate('PeriodTrackingScreen')]);
  }

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} />}>
      <Heading title="Settings" subtitle="Your numbers shape every target in the app." />

      <Section title="My metrics">
        <ListCard>
          {metrics.map(([title, sub, value, go], i) => (
            <ListRow
              key={title}
              title={title}
              subtitle={sub}
              value={value}
              chevron
              onPress={go}
              last={i === metrics.length - 1}
            />
          ))}
        </ListCard>
      </Section>

      <Section title="App">
        <ListCard>
          <ListRow title="Rate Fitsera" subtitle="Tell us how we are doing on the store" chevron onPress={rateApp} />
          <ListRow
            title="Check for updates"
            value={currentVersion() ? `v${currentVersion()}` : undefined}
            chevron
            onPress={checkUpdates}
          />
          <ListRow
            title="Watch & health data"
            subtitle={`Heart rate, SpO2, sleep and workouts via ${STORE_NAME}`}
            chevron
            onPress={() => navigation.navigate('ConnectDevices')}
          />
          <ListRow
            title="Notifications"
            subtitle="Water, meal and workout reminders"
            right={<Switch value={notif} onChange={toggleNotif} label="Notifications" />}
          />
          {notif && rem ? (
            <>
              <ListRow
                title="Water"
                subtitle={rem.water ? `Every ${rem.waterEveryHours || 3} hours · stops when goal is met` : 'Off'}
                right={<Switch value={rem.water} onChange={(v) => toggleReminder('water', v)} label="Water reminders" />}
              />
              {rem.water ? (
                <ListRow
                  title="Water reminder every"
                  right={
                    <Segmented
                      inset
                      value={Number(rem.waterEveryHours) || 3}
                      onChange={async (h) => {
                        setRem((r) => ({ ...r, waterEveryHours: h }));
                        await updateReminderPrefs({ waterEveryHours: h });
                      }}
                      options={WATER_INTERVALS.map((h) => ({ value: h, label: `${h}h` }))}
                    />
                  }
                />
              ) : null}
              {waterLiveSupported() ? (
                <ListRow
                  title="Drink buttons"
                  subtitle="Log water right from the reminder: your glass, a bottle or any amount"
                  right={
                    <Switch
                      value={rem.waterBottle !== false}
                      onChange={async (v) => {
                        await toggleReminder('waterBottle', v);
                        syncWaterLive();
                      }}
                      label="Drink buttons on water reminders"
                    />
                  }
                />
              ) : null}
              {Platform.OS === 'android' ? (
                <ListRow
                  title="Pop-up reminders"
                  subtitle="Turn on floating notifications"
                  chevron
                  onPress={openPopupSettings}
                />
              ) : null}
              <ListRow
                title="Meal logging"
                subtitle="Skipped for meals you've already logged"
                right={<Switch value={rem.meals} onChange={(v) => toggleReminder('meals', v)} label="Meal reminders" />}
              />
              <ListRow
                title="Workout"
                subtitle={rem.workout ? `Daily at ${timeLabel(rem.workoutHour ?? 18, rem.workoutMinute || 0)}` : 'Off'}
                right={<Switch value={rem.workout} onChange={(v) => toggleReminder('workout', v)} label="Workout reminders" />}
              />
              {rem.workout ? (
                <ListRow
                  title="Workout reminder time"
                  value={timeLabel(rem.workoutHour ?? 18, rem.workoutMinute || 0)}
                  chevron
                  onPress={() => setPickWorkoutTime(true)}
                />
              ) : null}
              <TimeSheet
                visible={pickWorkoutTime}
                title="Workout reminder"
                hour={rem.workoutHour ?? 18}
                minute={rem.workoutMinute || 0}
                onClose={() => setPickWorkoutTime(false)}
                onSet={async (h, m) => {
                  setRem((r) => ({ ...r, workoutHour: h, workoutMinute: m }));
                  await updateReminderPrefs({ workoutHour: h, workoutMinute: m });
                  setRem(await getReminderPrefs());
                }}
              />
            </>
          ) : null}
          {adChoices ? (
            <ListRow title="Privacy choices for ads" subtitle="Change or withdraw your ad consent" chevron onPress={showAdPrivacyChoices} />
          ) : null}
          <ListRow
            title="Units"
            last
            right={
              <Segmented
                inset
                value={units}
                onChange={setUnits}
                options={[
                  { value: 'metric', label: 'Metric' },
                  { value: 'imperial', label: 'Imperial' },
                ]}
              />
            }
          />
        </ListCard>
      </Section>

      <Section title="Account">
        <ListCard>
          <ListRow
            title="Phone number"
            subtitle="Syncs your gym membership"
            value={user?.phone ? user.phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2') : 'Add'}
            chevron
            onPress={() => navigation.navigate('PhoneNumber')}
          />
          <ListRow title="Log out" chevron onPress={logout} />
          <ListRow
            title="Delete account"
            subtitle="Permanently remove your data"
            danger
            last
            onPress={deleting ? undefined : confirmDelete}
            right={deleting ? <ActivityIndicator color={colors.red} /> : null}
          />
        </ListCard>
      </Section>

      <View style={styles.secure}>
        <Icon name="lock" size={16} color={colors.label2} />
        <Txt style={styles.secureText}>Your data is encrypted</Txt>
      </View>
      <Txt style={styles.credits}>Maps © OpenStreetMap contributors · OpenFreeMap. Exercise images © Gym visual.</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secureText: { fontSize: 13, color: colors.label2 },
  credits: { fontSize: 11, color: colors.label3, textAlign: 'center', marginHorizontal: 24 },
});
