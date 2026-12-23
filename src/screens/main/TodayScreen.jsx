import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import {
  IconTile,
  ListCard,
  ListRow,
  PageTitle,
  PillButton,
  ProgressBar,
  RoundButton,
  Screen,
  Section,
  StatTile,
  Txt,
} from '../../components/ui';
import { colors, radii } from '../../theme/opengym';
import { useAuth } from '../../context/AuthContext';
import { fetchProfile } from '../../api/services/profileService';
import { getDiaryEntry } from '../../api/services/diaryService';
import {
  getCaloriesBurnedForDate,
  getStepsForDate,
  getStepsGoal,
  getTodayCaloriesBurned,
  getTodaySteps,
  initializeHealthKit,
  startStepTracking,
  stopStepTracking,
} from '../../services/healthService';
import { getWaterGoal, getWaterIntakeForDate } from '../../services/waterIntakeService';
import { onWaterLiveChange } from '../../services/waterLive';
import { getActivityMap, markDayActive } from '../../services/activityCalendarService';
import { toLocalISODate } from '../../utils/date';
import {
  bmiOf,
  calorieGoalsOf,
  firstName,
  fmt,
  setupProgress,
  todayLabel,
} from '../../utils/profileTargets';
import { formatWeight, useUnits } from '../../services/unitsService';
import { nextWorkoutSummary } from './trainState';
import { HealthConnectCard, useHealthStatus } from '../../components/health/HealthConnectCard';
import { getHeartRateDay, getTodayActivity } from '../../services/healthStore';
import { useSelectedDay } from '../../context/SelectedDayContext';
import { getWeightLog, weightOn } from '../../api/services/weightService';
import { getWorkoutHistory } from '../../services/workoutLogService';
import DayBar from '../../components/home/DayBar';
import WeightCard from '../../components/home/WeightCard';
import CardioRow from '../../components/home/CardioRow';
import { useInboxUnread } from './NotificationsScreen';
import ShareDaySheet from '../../components/health/ShareDaySheet';
import { bmiCategory } from '../../utils/autoGoals';
import { cycleOn, getPeriodSettings } from '../../services/periodTrackingService';

const WATCH_CARD_HIDDEN_KEY = 'fitsera_hide_watch_card';

const RING = 196;
const R = 88;
const CIRC = 2 * Math.PI * R;

/** Consecutive active days ending today (or yesterday if today isn't active yet). */
export function streakFrom(map) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  if (!(map[toLocalISODate(d)]?.level > 0)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (map[toLocalISODate(d)]?.level > 0 && n < 366) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

const SETUP_ROUTES = ['PersonalDetails', 'BodyEdit', 'PlanEdit', 'CalorieGoalsScreen', 'PersonalDetails'];
const SETUP_HINTS = [
  'Add your name and birthday to personalise targets',
  'Add your body stats to unlock BMI and calorie targets',
  'Pick a goal to get workouts and calories that fit',
  'Set your daily calorie target',
  'Add your location to finish your profile',
];

export default function TodayScreen({ navigation }) {
  const unread = useInboxUnread();
  const { user } = useAuth();
  const units = useUnits();
  const { day, iso, isToday, canGoBack, canGoForward, shiftDay } = useSelectedDay();
  const [weightLog, setWeightLog] = useState([]);
  const [doneWorkouts, setDoneWorkouts] = useState([]);
  // Gym workouts and walks / runs get their own rows.
  const gymDone = doneWorkouts.filter((w) => !w.cardio);
  const cardioDone = doneWorkouts.filter((w) => w.cardio);
  const [profile, setProfile] = useState(null);
  const [steps, setSteps] = useState(0);
  const [stepGoal, setStepGoalState] = useState(10000);
  const [burned, setBurned] = useState(0);
  const [water, setWater] = useState({ litres: 0, goal: 3 });
  const [eaten, setEaten] = useState(0);
  const [streak, setStreak] = useState(0);
  const [workout, setWorkout] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [heart, setHeart] = useState(null);
  const [distanceM, setDistanceM] = useState(null);
  const [sharingDay, setSharingDay] = useState(false);
  const [cycleState, setCycleState] = useState(null);
  const [health, refreshHealth] = useHealthStatus();
  // "Connect your watch" can be dismissed; it stays reachable from Settings → Connect devices.
  const [watchCardHidden, setWatchCardHidden] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(WATCH_CARD_HIDDEN_KEY)
      .then((v) => setWatchCardHidden(v === '1'))
      .catch(() => setWatchCardHidden(false));
  }, []);
  const hideWatchCard = () => {
    setWatchCardHidden(true);
    AsyncStorage.setItem(WATCH_CARD_HIDDEN_KEY, '1').catch(() => {});
  };
  const profileRef = useRef(null);
  const loadSeq = useRef(0);

  /** Everything on Home for the selected day. Stale responses (after a fast swipe) are dropped. */
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const fresh = () => seq === loadSeq.current;
    const p = await fetchProfile().catch(() => null);
    profileRef.current = p;
    if (!fresh()) return;
    setProfile(p);

    const [s, goal, wl, wg, map, w, wlog, history, pt] = await Promise.all([
      getStepsForDate(iso).catch(() => 0),
      getStepsGoal().catch(() => 10000),
      getWaterIntakeForDate(iso).catch(() => 0),
      getWaterGoal().catch(() => 3),
      getActivityMap().catch(() => ({})),
      nextWorkoutSummary().catch(() => null),
      getWeightLog().catch(() => []),
      getWorkoutHistory().catch(() => []),
      getPeriodSettings().catch(() => null),
    ]);
    const kcal = p ? await getCaloriesBurnedForDate(iso, p, s).catch(() => 0) : 0;
    if (!fresh()) return;
    setSteps(s || 0);
    setStepGoalState(goal || 10000);
    setWater({ litres: wl || 0, goal: wg || 3 });
    setBurned(kcal || 0);
    setStreak(streakFrom(map));
    setWorkout(w);
    setWeightLog(wlog || []);
    setCycleState(pt);
    setDoneWorkouts((history || []).filter((h) => h.date === iso));
    getHeartRateDay(day)
      .then((h) => fresh() && setHeart(h))
      .catch(() => fresh() && setHeart(null));
    getTodayActivity(day)
      .then((a) => fresh() && setDistanceM(a?.distanceM ?? null))
      .catch(() => fresh() && setDistanceM(null));
    if (s > 0) markDayActive(iso, s >= 5000 ? 3 : s >= 1000 ? 2 : 1).catch(() => {});

    try {
      const entry = await getDiaryEntry(iso);
      if (fresh()) setEaten(parseFloat(entry?.totalCalories) || 0);
    } catch {
      if (fresh()) setEaten(0);
    }
  }, [iso, day]);

  // Swipe the page right for the previous day, left for the next one.
  const { width } = useWindowDimensions();
  const slide = useRef(new Animated.Value(0)).current;
  const nav = useRef({ canGoBack, canGoForward, shiftDay, width });
  nav.current = { canGoBack, canGoForward, shiftDay, width };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderMove: (_e, g) => {
          const { canGoBack: back, canGoForward: fwd } = nav.current;
          // Resist when there is nothing further that way.
          const allowed = (g.dx > 0 && back) || (g.dx < 0 && fwd);
          slide.setValue(allowed ? g.dx : g.dx / 4);
        },
        onPanResponderRelease: (_e, g) => {
          const { canGoBack: back, canGoForward: fwd, shiftDay: shift, width: w } = nav.current;
          const dir = g.dx > 70 || g.vx > 0.6 ? 1 : g.dx < -70 || g.vx < -0.6 ? -1 : 0;
          if ((dir === 1 && back) || (dir === -1 && fwd)) {
            Animated.timing(slide, { toValue: dir * w, duration: 160, useNativeDriver: true }).start(() => {
              shift(dir === 1 ? -1 : 1);
              slide.setValue(-dir * w * 0.6);
              Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
            });
          } else {
            Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [slide],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const loadRef = useRef(load);
  loadRef.current = load;
  // Glasses logged from the water notification / lock screen.
  useEffect(() => onWaterLiveChange(() => loadRef.current()), []);
  useEffect(() => {
    initializeHealthKit().then((ok) => {
      if (!ok) startStepTracking();
      // Permission sheet may have just been answered — pick up the new state and data.
      refreshHealth();
      loadRef.current();
    });
    return () => stopStepTracking();
  }, []);

  // Live step count only while looking at today.
  useEffect(() => {
    if (!isToday) return undefined;
    const id = setInterval(async () => {
      try {
        setSteps(await getTodaySteps());
        if (profileRef.current) setBurned(await getTodayCaloriesBurned(profileRef.current));
      } catch {
        /* ignore */
      }
    }, 30000);
    return () => clearInterval(id);
  }, [isToday]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshHealth();
    await load();
    setRefreshing(false);
  };

  const name = firstName(profile, user);
  const { bmi } = bmiOf(profile);
  // BMI from the weight on the selected day when we have one.
  const bmiShown = (() => {
    const w = weightOn(weightLog, iso);
    const h = Number(profile?.heightCm);
    return w && h ? w.weightKg / (h / 100) ** 2 : bmi;
  })();
  const kcalGoal = calorieGoalsOf(profile).calories || 2000;
  const setup = setupProgress(profile);
  const stepRatio = stepGoal ? Math.min(1, steps / stepGoal) : 0;
  const strideM = profile?.heightCm ? (Number(profile.heightCm) * 0.415) / 100 : 0.75;
  // Watch-measured distance when available, stride estimate otherwise.
  const km = distanceM != null ? distanceM / 1000 : (steps * strideM) / 1000;
  const activeMin = Math.round(steps / 100);
  const dayWeight = weightOn(weightLog, iso);
  const female = String(profile?.gender || '').toLowerCase() === 'female';
  const cycle = female && cycleState?.enabled ? cycleOn(cycleState, iso) : null;
  const cycleSub = !cycleState?.enabled
    ? 'Track your period and cycle'
    : !cycle
      ? 'Log your period to see predictions'
      : cycle.onPeriod
        ? 'Period day'
        : cycle.late > 0
          ? `Period ${cycle.late} ${cycle.late === 1 ? 'day' : 'days'} late`
          : cycle.daysUntilNext === 0
            ? 'Period expected today'
            : `${cycle.phase} · period in ${cycle.daysUntilNext} ${cycle.daysUntilNext === 1 ? 'day' : 'days'}`;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <PageTitle
        eyebrow={todayLabel()}
        title={name ? `Hi, ${name}` : 'Hi there'}
        action={
          <View style={styles.topActions}>
            <View>
              <RoundButton
                icon="bell"
                label={unread ? `Notifications, ${unread} new` : 'Notifications'}
                onPress={() => navigation.navigate('Notifications')}
              />
              {unread ? (
                <View style={styles.bellDot} pointerEvents="none">
                  <Txt style={styles.bellDotText}>{unread > 9 ? '9+' : unread}</Txt>
                </View>
              ) : null}
            </View>
            <RoundButton icon="sliders" label="Settings" onPress={() => navigation.navigate('Settings')} />
          </View>
        }
      />

      <DayBar />

      <Animated.View {...pan.panHandlers} style={[styles.page, { transform: [{ translateX: slide }] }]}>

      {profile && setup.done < setup.total ? (
        <Pressable
          onPress={() => navigation.navigate(SETUP_ROUTES[setup.nextIndex] || 'Settings', { editMode: true, isEditing: true, userProfile: profile })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.setup, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.setupHead}>
            <Txt style={styles.setupTitle}>Finish setting up</Txt>
            <Txt style={styles.setupMeta}>
              {setup.done} of {setup.total} done
            </Txt>
          </View>
          <ProgressBar value={setup.done / setup.total} track={colors.inkTrack} fill={colors.lime} />
          <Txt style={styles.setupMeta}>{SETUP_HINTS[setup.nextIndex]}</Txt>
        </Pressable>
      ) : null}

      {!watchCardHidden && health && ['disconnected', 'install', 'update'].includes(health.state) ? (
        <HealthConnectCard
          status={health}
          compact
          onDismiss={hideWatchCard}
          onChange={async () => {
            await refreshHealth();
            load();
          }}
        />
      ) : null}

      <Pressable
        onPress={() => navigation.navigate('Activity')}
        accessibilityRole="button"
        accessibilityLabel={`${fmt(steps)} of ${fmt(stepGoal)} steps. Open activity`}
        style={({ pressed }) => [styles.stepsCard, pressed && { opacity: 0.9 }]}
      >
        <View style={{ width: RING, height: RING }}>
          <Svg width={RING} height={RING} style={{ transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={RING / 2} cy={RING / 2} r={R} fill="none" stroke={colors.surface3} strokeWidth={10} />
            <Circle
              cx={RING / 2}
              cy={RING / 2}
              r={R}
              fill="none"
              stroke={colors.ink}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={`${CIRC * stepRatio} ${CIRC}`}
            />
          </Svg>
          <View style={styles.ringCenter}>
            <Txt style={styles.ringValue}>{fmt(steps)}</Txt>
            <Txt style={styles.ringSub}>of {fmt(stepGoal)} steps</Txt>
          </View>
        </View>
        <View style={styles.triple}>
          <View style={styles.tripleCell}>
            <Txt style={styles.tripleValue}>{fmt(burned)}</Txt>
            <Txt style={styles.tripleLabel}>kcal burned</Txt>
          </View>
          <View style={[styles.tripleCell, styles.tripleMid]}>
            <Txt style={styles.tripleValue}>{km.toFixed(1)}</Txt>
            <Txt style={styles.tripleLabel}>km</Txt>
          </View>
          <View style={styles.tripleCell}>
            <Txt style={styles.tripleValue}>{activeMin}</Txt>
            <Txt style={styles.tripleLabel}>active min</Txt>
          </View>
        </View>
        {/* Share / save the day's steps as an image, like a walk or run. */}
        <View style={styles.stepsShare}>
          <RoundButton icon="share" size={38} bg={colors.surface2} label="Share your steps" onPress={() => setSharingDay(true)} />
        </View>
      </Pressable>
      <ShareDaySheet
        visible={sharingDay}
        onClose={() => setSharingDay(false)}
        day={{ steps, goal: stepGoal, kcal: burned, km, activeMin, iso }}
      />

      {isToday ? <CardioRow navigation={navigation} /> : null}

      <Section title={isToday ? 'Today' : 'That day'}>
        <ListCard>
          <ListRow
            left={<IconTile name="water" />}
            onPress={() => navigation.navigate('Hydration')}
          >
            <View style={styles.rowHead}>
              <Txt style={styles.rowTitle}>Water</Txt>
              <Txt style={styles.rowValue}>
                {water.litres.toFixed(1)} / {water.goal.toFixed(1)} L
              </Txt>
            </View>
            <ProgressBar value={water.goal ? water.litres / water.goal : 0} style={{ marginTop: 6 }} />
          </ListRow>
          <ListRow
            left={<IconTile name="heart" bg={colors.redSoft} />}
            title="Heart rate"
            subtitle={
              heart?.latest
                ? `${heart.min}–${heart.max} bpm`
                : health?.state === 'connected'
                  ? 'No readings'
                  : 'Connect your watch'
            }
            value={heart?.latest ? `${heart.latest.bpm} bpm` : ''}
            chevron
            onPress={() => navigation.navigate(health?.state === 'connected' ? 'Vitals' : 'ConnectDevices')}
          />
          {female ? (
            <ListRow
              left={<IconTile name="cycle" bg={colors.pinkSoft} color={colors.pink} />}
              title="Cycle"
              subtitle={cycleSub}
              value={cycle ? `Day ${cycle.day}` : ''}
              right={cycle?.onPeriod ? <View style={styles.periodDot} /> : null}
              chevron
              onPress={() => navigation.navigate('PeriodTrackingScreen')}
            />
          ) : null}
          <ListRow left={<IconTile name="eat" />} onPress={() => navigation.navigate('MainTabs', { screen: 'Eat' })}>
            <View style={styles.rowHead}>
              <Txt style={styles.rowTitle}>Calories</Txt>
              <Txt style={styles.rowValue}>
                {fmt(eaten)} / {fmt(kcalGoal)}
              </Txt>
            </View>
            <ProgressBar value={kcalGoal ? eaten / kcalGoal : 0} style={{ marginTop: 6 }} />
          </ListRow>
          {isToday && !gymDone.length ? (
            <ListRow
              left={<IconTile name="train" />}
              title={workout?.title || 'Workout'}
              subtitle={workout?.subtitle || 'Open your plan'}
              onPress={() => navigation.navigate('Train')}
              right={<PillButton title="Start" onPress={() => navigation.navigate('Train')} />}
              last={!cardioDone.length}
            />
          ) : (
            <ListRow
              left={<IconTile name="train" bg={gymDone.length ? colors.lime : undefined} />}
              title={gymDone.length ? gymDone.map((w) => w.dayName || 'Workout').join(', ') : 'No workout logged'}
              subtitle={
                gymDone.length
                  ? [
                      `${gymDone.reduce((t, w) => t + (w.durationMin || 0), 0)} min`,
                      (() => {
                        const ex = gymDone.reduce((t, w) => t + (w.exercises || []).filter((e) => e.done).length, 0);
                        return ex ? `${ex} exercises done` : null;
                      })(),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Rest day'
              }
              onPress={() => navigation.navigate('Train')}
              last={!cardioDone.length}
            />
          )}
          {cardioDone.length ? (
            <ListRow
              left={
                <IconTile
                  name={cardioDone.some((w) => w.cardio?.kind === 'run') ? 'run' : cardioDone.some((w) => w.cardio?.kind === 'cycle') ? 'cycle' : 'walk'}
                  bg={colors.lime}
                />
              }
              title={cardioDone.map((w) => w.dayName || ({ run: 'Run', cycle: 'Ride' }[w.cardio?.kind] || 'Walk')).join(', ')}
              subtitle={[
                `${cardioDone.reduce((t, w) => t + (w.durationMin || 0), 0)} min`,
                (() => {
                  const km = cardioDone.reduce((t, w) => t + (w.cardio?.km || 0), 0);
                  return km ? `${km.toFixed(2)} km` : null;
                })(),
                (() => {
                  const st = cardioDone.reduce((t, w) => t + (w.cardio?.steps || 0), 0);
                  return st ? `${fmt(st)} steps` : null;
                })(),
              ]
                .filter(Boolean)
                .join(' · ')}
              chevron
              onPress={() => navigation.navigate('CardioHistory')}
              last
            />
          ) : null}
        </ListCard>
      </Section>

      <Section title="Body">
        <WeightCard
          log={
            weightLog.length || !profile?.weightKg
              ? weightLog
              : [{ date: toLocalISODate(new Date(profile.updatedAt || Date.now())), weightKg: Number(profile.weightKg) }]
          }
          iso={iso}
          isToday={isToday}
          units={units}
          onOpen={() => navigation.navigate('Weight')}
          onChange={(next) => {
            setWeightLog(next);
            fetchProfile()
              .then((p) => {
                profileRef.current = p;
                setProfile(p);
              })
              .catch(() => {});
          }}
        />
        <View style={styles.tiles}>
          <StatTile label="BMI" value={bmiShown ? bmiShown.toFixed(1) : '—'} note={bmiShown ? bmiCategory(bmiShown) : null} />
          <StatTile
            label="Weight"
            value={dayWeight ? formatWeight(dayWeight.weightKg, units).split(' ')[0] : profile?.weightKg ? formatWeight(Number(profile.weightKg), units).split(' ')[0] : '—'}
            unit={dayWeight || profile?.weightKg ? (units === 'imperial' ? 'lb' : 'kg') : null}
          />
          <StatTile label="Streak" value={streak} unit={streak === 1 ? 'day' : 'days'} />
        </View>
      </Section>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topActions: { flexDirection: 'row', gap: 8 },
  bellDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.red,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDotText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  setup: { gap: 12, padding: 16, paddingHorizontal: 18, borderRadius: radii.card, backgroundColor: colors.ink },
  setupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  setupTitle: { fontSize: 15, fontWeight: '600', color: colors.onInk },
  setupMeta: { fontSize: 13, color: colors.inkMuted },

  stepsCard: {
    alignItems: 'center',
    gap: 20,
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 22,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
  },
  stepsShare: { position: 'absolute', top: 12, right: 12 },
  ringCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 24 },
  ringValue: { fontSize: 40, lineHeight: 44, fontWeight: '600', letterSpacing: -1.2, includeFontPadding: false, textAlign: 'center' },
  ringSub: { fontSize: 14, lineHeight: 18, color: colors.label2, includeFontPadding: false, textAlign: 'center' },
  triple: { alignSelf: 'stretch', flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.sep, paddingTop: 18 },
  tripleCell: { flex: 1, alignItems: 'center', gap: 2 },
  tripleMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.sep },
  tripleValue: { fontSize: 18, lineHeight: 22, fontWeight: '600' },
  tripleLabel: { fontSize: 12, color: colors.label2 },

  rowHead: { flexDirection: 'row', justifyContent: 'space-between' },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowValue: { fontSize: 14, color: colors.label2 },
  tiles: { flexDirection: 'row', gap: 10 },
  page: { gap: 20 },
  periodDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.pink },
});
