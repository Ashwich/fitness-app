import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, Icon, ListCard, ListRow, Screen, StatTile, TopBar, Txt } from '../../components/ui';
import { cardioTotals, getCardioHistory, onCardioHistoryChange } from '../../services/cardioHistory';
import { colors } from '../../theme/opengym';
import { fetchProfile } from '../../api/services/profileService';
import {
  CARDIO_KINDS,
  RACE_TARGETS,
  RIDE_TARGETS,
  clock,
  discardCardio,
  finishCardio,
  onCardioChange,
  pauseCardio,
  restoreCardio,
  resumeCardio,
  snapshot,
  startCardio,
} from '../../services/cardioLiveService';
import { askLocation, currentRoute, hereNow, onRouteChange, watchHere } from '../../services/routeTracker';
import RouteMap from '../../components/health/RouteMap';
import ShareRouteSheet from '../../components/health/ShareRouteSheet';
import { maybeAskForRating } from '../../services/rateApp';
import { requestBadgeCheck } from '../../services/badges';

const GOAL_KEY = 'fitsera_cardio_goal_v1';
const kindIcon = (k) => ({ run: 'run', cycle: 'cycle' }[k] || 'walk');

/**
 * Start a walk, run or ride: live time, steps (not on a ride), distance and calories here
 * and in a notification (Live Activity on iPhone). Optionally with a distance goal (5K,
 * 10K, half marathon, marathon or your own km). Finishing saves it with its route,
 * kilometre splits and rests.
 * The screen doesn't scroll: the map takes the free space, so drags pan the map.
 */
export default function CardioScreen({ navigation, route }) {
  const [kind, setKind] = useState(route?.params?.kind || 'walk');
  const [live, setLive] = useState({ active: false });
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState([]);
  const [here, setHere] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [past, setPast] = useState([]);
  const [me, setMe] = useState(undefined); // undefined = looking, null = not allowed
  const [watchTry, setWatchTry] = useState(0);
  // Distance goal: null (free), a preset id, or 'custom' with customKm.
  const [goalId, setGoalId] = useState(null);
  const [customKm, setCustomKm] = useState('');
  const [askCustom, setAskCustom] = useState(false);
  const targets = kind === 'cycle' ? RIDE_TARGETS : RACE_TARGETS;
  const target =
    goalId === 'custom'
      ? Number(customKm) > 0
        ? { km: Number(customKm), label: `${Number(customKm)} km`, custom: true }
        : null
      : targets.find((t) => t.id === goalId) || null;

  // The last goal picked comes back next time.
  useEffect(() => {
    AsyncStorage.getItem(GOAL_KEY)
      .then((raw) => {
        const g = JSON.parse(raw || 'null');
        if (g?.goalId) setGoalId(g.goalId);
        if (g?.customKm) setCustomKm(String(g.customKm));
      })
      .catch(() => {});
  }, []);
  const pickGoal = (id) => {
    setGoalId(id);
    AsyncStorage.setItem(GOAL_KEY, JSON.stringify({ goalId: id, customKm }))
      .catch(() => {});
  };
  const pickKind = (k) => {
    setKind(k);
    // Walk / run goals and ride goals are different lists.
    if ((k === 'cycle') !== (kind === 'cycle') && goalId !== 'custom') setGoalId(null);
  };

  useEffect(() => {
    const off = onCardioChange(setLive);
    const offRoute = onRouteChange((segs) => setPath(segs.map((seg) => seg.slice())));
    restoreCardio();
    currentRoute().then((segs) => setPath(segs || []));
    // Show their streets before they start (asks for location the first time).
    hereNow().then(setHere);
    getCardioHistory().then(setPast);
    const offPast = onCardioHistoryChange((l) => setPast([...l]));
    return () => {
      off();
      offRoute();
      offPast();
    };
  }, []);

  // Live "you are here" dot while choosing walk / run, and at the start of one until the
  // route has its first points (stops on the summary).
  const showingSummary = Boolean(summary);
  useEffect(() => {
    if (showingSummary) return undefined;
    setMe(undefined);
    return watchHere(setMe);
  }, [showingSummary, watchTry]);
  const hasPath = path.some((seg) => seg.length > 0);

  const start = async () => {
    setBusy(true);
    try {
      const profile = await fetchProfile().catch(() => null);
      setSummary(null);
      await startCardio(kind, { bodyKg: profile?.weightKg, heightCm: profile?.heightCm, target });
    } finally {
      setBusy(false);
    }
  };

  // Swiped on Today ("swipe → run, ← walk"): start straight away, unless one is already going.
  useEffect(() => {
    if (!route?.params?.autostart) return undefined;
    navigation.setParams({ autostart: false });
    const t = setTimeout(async () => {
      await restoreCardio();
      if (!snapshot().active) start();
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () =>
    Alert.alert(`Finish ${live.label?.toLowerCase() || 'activity'}?`, 'It will be saved to today.', [
      { text: 'Keep going', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => discardCardio(),
      },
      {
        text: 'Finish',
        onPress: async () => {
          setBusy(true);
          const done = await finishCardio();
          setSummary(done);
          // New step badges get their moment; the rating ask waits until after it.
          setTimeout(() => requestBadgeCheck({ force: true }), 600);
          if (done?.elapsedSec >= 300) setTimeout(() => maybeAskForRating(), 6000);
          setBusy(false);
        },
      },
    ]);

  const title = live.active ? live.label : summary ? `${summary.label} saved` : 'Walk, run or ride';
  const ride = (live.active ? live.kind : summary?.kind) === 'cycle';
  const savedId = summary && (summary.elapsedSec >= 60 || summary.steps >= 100) ? `c_${summary.startedAt}` : null;
  const pace = summary?.paceSec
    ? `${Math.floor(summary.paceSec / 60)}:${String(summary.paceSec % 60).padStart(2, '0')}`
    : null;

  return (
    <Screen
      scroll={false}
      contentStyle={styles.content}
      header={<TopBar onBack={() => navigation.goBack()} title={title} />}
    >
      {live.active ? (
        <>
          <View style={styles.hero}>
            <Txt style={styles.clock} accessibilityLabel={`Time ${clock(live.elapsedSec)}`}>
              {clock(live.elapsedSec)}
            </Txt>
            <View style={[styles.badge, live.paused && { backgroundColor: colors.surface2 }]}>
              <Icon name={kindIcon(live.kind)} size={16} />
              <Txt style={styles.badgeText}>{live.paused ? 'Paused' : 'In progress'}</Txt>
            </View>
          </View>
          <RouteMap route={path} center={here || me} me={hasPath ? null : me} live height={null} style={styles.map} />
          {live.target ? <GoalProgress live={live} /> : null}
          <View style={styles.tiles}>
            {live.kind === 'cycle' ? (
              <StatTile label="Speed" value={String(live.kmh || 0)} unit="km/h" />
            ) : (
              <StatTile label="Steps" value={live.steps.toLocaleString('en-IN')} />
            )}
            <StatTile label="Distance" value={live.km.toFixed(2)} unit="km" />
            <StatTile label="Burned" value={live.kcal} unit="kcal" tone="lime" />
          </View>
          <View style={styles.row}>
            <Button
              style={{ flex: 1 }}
              variant="secondary"
              title={live.paused ? 'Resume' : 'Pause'}
              onPress={live.paused ? resumeCardio : pauseCardio}
            />
            <Button style={{ flex: 1 }} title="Finish" loading={busy} onPress={finish} />
          </View>
          <Txt style={styles.foot}>
            {live.gps ? 'Your route is drawn in green, also with the screen off. ' : 'Allow location to draw your route and measure your distance. '}
            {Platform.OS === 'ios' ? 'Shown on your lock screen.' : 'Shown in your notifications, with pause and finish.'}
          </Txt>
        </>
      ) : summary ? (
        <>
          {summary.route?.some((seg) => seg.length > 1) ? (
            <RouteMap route={summary.route} height={null} style={styles.map} />
          ) : (
            <View style={[styles.map, styles.noRoute]}>
              <Icon name={kindIcon(summary.kind)} size={30} />
              <Txt style={styles.foot}>Added to today&apos;s activity and streak.</Txt>
            </View>
          )}
          <View style={styles.tiles}>
            <StatTile label="Time" value={clock(summary.elapsedSec)} size={18} />
            <StatTile label="Distance" value={summary.km.toFixed(2)} unit="km" size={18} />
            <StatTile label="Burned" value={summary.kcal} unit="kcal" tone="lime" size={18} />
          </View>
          {summary.race ? (
            <View style={[styles.goalDone, !summary.race.reached && { backgroundColor: colors.surface }]}>
              <Icon name={summary.race.reached ? 'medal' : 'info'} size={18} />
              <Txt style={styles.goalDoneText}>
                {summary.race.reached
                  ? `${summary.race.label} done in ${clock(summary.race.finishSec || summary.elapsedSec)}!`
                  : `${summary.race.label} goal: ${Math.max(0, summary.race.km - summary.km).toFixed(2)} km short this time`}
              </Txt>
            </View>
          ) : null}
          <View style={styles.tiles}>
            {ride ? (
              <StatTile label="Avg speed" value={summary.analysis?.avgKmh != null ? String(summary.analysis.avgKmh) : '—'} unit="km/h" size={18} />
            ) : (
              <StatTile label="Steps" value={summary.steps.toLocaleString('en-IN')} size={18} />
            )}
            <StatTile label="Pace" value={pace || '—'} unit={pace ? '/km' : null} size={18} />
            {summary.analysis ? <StatTile label="Rested" value={clock(summary.analysis.restSec)} size={18} /> : null}
          </View>
          <View style={styles.row}>
            <Button
              style={{ flex: 1 }}
              title="Share / save"
              variant="secondary"
              icon="share"
              onPress={() => setSharing(true)}
            />
            <Button style={{ flex: 1 }} title="Done" onPress={() => navigation.goBack()} />
          </View>
          <View style={styles.row}>
            {savedId ? (
              <Button
                style={{ flex: 1 }}
                height={44}
                title="Splits & rests"
                variant="ghost"
                onPress={() => navigation.navigate('CardioDetail', { id: savedId })}
              />
            ) : (
              <Button style={{ flex: 1 }} height={44} title="Start another" variant="ghost" onPress={() => setSummary(null)} />
            )}
            <Button
              style={{ flex: 1 }}
              height={44}
              title="All activities"
              variant="ghost"
              onPress={() => navigation.navigate('CardioHistory')}
            />
          </View>
        </>
      ) : (
        <>
          <View style={styles.map}>
            <RouteMap route={[]} center={here || me} me={me} live height={null} style={{ flex: 1 }} />
            {!me ? (
              <View style={styles.mapNote} pointerEvents="box-none">
                {me === null ? (
                  <Pressable
                    style={styles.mapNoteBox}
                    onPress={async () => {
                      if (await askLocation()) setWatchTry((n) => n + 1);
                      else Linking.openSettings();
                    }}
                    accessibilityRole="button"
                  >
                    <Txt style={styles.mapNoteText}>Allow location to see where you are</Txt>
                  </Pressable>
                ) : (
                  <View style={styles.mapNoteBox} pointerEvents="none">
                    <Txt style={styles.mapNoteText}>Finding your location…</Txt>
                  </View>
                )}
              </View>
            ) : null}
          </View>
          <View style={styles.row}>
            {Object.entries(CARDIO_KINDS).map(([key, k]) => {
              const on = key === kind;
              return (
                <Pressable
                  key={key}
                  onPress={() => pickKind(key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.choice, on && styles.choiceOn]}
                >
                  <Icon name={k.icon} size={24} color={on ? colors.onInk : colors.label} />
                  <Txt style={[styles.choiceText, on && { color: colors.onInk }]}>{k.label}</Txt>
                </Pressable>
              );
            })}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.goals} style={{ flexGrow: 0 }}>
            <GoalChip label="No goal" on={!goalId} onPress={() => pickGoal(null)} />
            {targets.map((t) => (
              <GoalChip key={t.id} label={t.label} on={goalId === t.id} onPress={() => pickGoal(t.id)} />
            ))}
            <GoalChip
              label={goalId === 'custom' && Number(customKm) > 0 ? `${Number(customKm)} km` : 'Custom'}
              icon="edit"
              on={goalId === 'custom'}
              onPress={() => setAskCustom(true)}
            />
          </ScrollView>
          <Button
            title={`Start ${CARDIO_KINDS[kind].label.toLowerCase()}${target ? ` · ${target.label}` : ''}`}
            loading={busy}
            onPress={start}
          />
          <PastCard past={past} onOpen={() => navigation.navigate('CardioHistory')} />
        </>
      )}
      <ShareRouteSheet visible={sharing} onClose={() => setSharing(false)} activity={summary} />
      <CustomGoalSheet
        visible={askCustom}
        value={customKm}
        ride={kind === 'cycle'}
        onClose={() => setAskCustom(false)}
        onSave={(km) => {
          setCustomKm(String(km));
          setGoalId('custom');
          setAskCustom(false);
          AsyncStorage.setItem(GOAL_KEY, JSON.stringify({ goalId: 'custom', customKm: km }))
            .catch(() => {});
        }}
      />
    </Screen>
  );
}

function GoalChip({ label, on, onPress, icon }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={[styles.goalChip, on && styles.goalChipOn]}
    >
      {icon ? <Icon name={icon} size={14} color={on ? colors.onInk : colors.label} /> : null}
      <Txt style={[styles.goalChipText, on && { color: colors.onInk }]}>{label}</Txt>
    </Pressable>
  );
}

/** Live: how far along the distance goal is, and the finish time once it's reached. */
function GoalProgress({ live }) {
  const done = Boolean(live.targetDoneSec);
  return (
    <View style={styles.goalBox} accessibilityLabel={done ? `${live.target.label} done` : `${live.targetLeftKm} km to go`}>
      <View style={styles.goalHead}>
        <Txt style={styles.goalTitle}>{live.target.label}</Txt>
        <Txt style={styles.goalLeft}>
          {done ? `Done in ${clock(live.targetDoneSec)} 🎉` : `${live.targetLeftKm.toFixed(2)} km to go`}
        </Txt>
      </View>
      <View style={styles.goalTrack}>
        <View style={[styles.goalFill, { width: `${Math.round((live.targetProgress || 0) * 100)}%` }]} />
      </View>
    </View>
  );
}

/** Type your own distance goal in km. */
function CustomGoalSheet({ visible, value, ride, onClose, onSave }) {
  const [text, setText] = useState(value || '');
  useEffect(() => {
    if (visible) setText(value || '');
  }, [visible, value]);
  const km = Math.round(Number(String(text).replace(',', '.')) * 100) / 100;
  const ok = km >= 0.5 && km <= (ride ? 400 : 200);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Txt style={styles.sheetTitle}>Your distance goal</Txt>
          <Txt style={styles.foot}>
            {ride ? 'How far do you want to ride?' : 'How far do you want to walk or run?'} Finish it to earn the
            Distance goal badge.
          </Txt>
          <View style={styles.kmRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              keyboardType="decimal-pad"
              placeholder={ride ? '30' : '7.5'}
              placeholderTextColor={colors.label4}
              style={styles.kmInput}
              autoFocus
              maxLength={6}
              accessibilityLabel="Distance in kilometres"
            />
            <Txt style={styles.kmUnit}>km</Txt>
          </View>
          <Button title="Set goal" disabled={!ok} onPress={() => onSave(km)} />
          <Button title="Cancel" variant="ghost" height={44} onPress={onClose} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Last activity and the week's totals; opens the full history. */
function PastCard({ past, onOpen }) {
  const last = past[0];
  const week = cardioTotals(past.filter((a) => a.startedAt >= Date.now() - 7 * 86400000));
  return (
    <ListCard>
      <ListRow
        title="My activities"
        subtitle={
          last
            ? `This week ${week.km.toFixed(1)} km · ${Math.round(week.kcal)} kcal · last ${last.label.toLowerCase()} ${last.km.toFixed(2)} km`
            : 'Each walk, run or ride is saved here with its route, splits and rests'
        }
        chevron
        last
        onPress={onOpen}
      />
    </ListCard>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 8, gap: 12 },
  map: { flex: 1, minHeight: 220, borderRadius: 20, overflow: 'hidden' },
  noRoute: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 8 },
  hero: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.lime,
  },
  badgeText: { fontSize: 13, fontWeight: '600' },
  clock: { fontSize: 48, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  tiles: { flexDirection: 'row', gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  foot: { fontSize: 12, color: colors.label3, textAlign: 'center', marginHorizontal: 16 },
  choice: {
    flex: 1,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  choiceOn: { backgroundColor: colors.ink },
  choiceText: { fontSize: 16, fontWeight: '600' },
  goals: { gap: 8, paddingHorizontal: 2 },
  goalChip: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goalChipOn: { backgroundColor: colors.ink },
  goalChipText: { fontSize: 14, fontWeight: '600' },
  goalBox: { backgroundColor: colors.surface, borderRadius: 16, padding: 12, gap: 8 },
  goalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  goalTitle: { fontSize: 15, fontWeight: '700' },
  goalLeft: { fontSize: 13, fontWeight: '600', color: colors.label2 },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surface3, overflow: 'hidden' },
  goalFill: { height: 8, borderRadius: 4, backgroundColor: colors.ink },
  goalDone: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.lime, borderRadius: 16, padding: 12 },
  goalDoneText: { flex: 1, fontSize: 15, fontWeight: '700' },
  sheetWrap: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.bg, borderRadius: 24, padding: 20, gap: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '700' },
  kmRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 16 },
  kmInput: { flex: 1, fontSize: 32, fontWeight: '700', paddingVertical: 12, color: colors.label },
  kmUnit: { fontSize: 18, fontWeight: '600', color: colors.label2 },
  mapNote: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 14 },
  mapNoteBox: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  mapNoteText: { fontSize: 13, fontWeight: '600' },
});
