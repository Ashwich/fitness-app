import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Icon, ListCard, ListRow, Screen, StatTile, TopBar, Txt } from '../../components/ui';
import { cardioTotals, getCardioHistory, onCardioHistoryChange } from '../../services/cardioHistory';
import { colors } from '../../theme/opengym';
import { fetchProfile } from '../../api/services/profileService';
import {
  CARDIO_KINDS,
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

/**
 * Start a walk or run: live time, steps, distance and calories here and in a
 * notification (Live Activity on iPhone). Finishing saves it to today's workouts.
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
      await startCardio(kind, { bodyKg: profile?.weightKg, heightCm: profile?.heightCm });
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

  const title = live.active ? live.label : summary ? `${summary.label} saved` : 'Walk or run';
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
              <Icon name={live.kind === 'run' ? 'run' : 'walk'} size={16} />
              <Txt style={styles.badgeText}>{live.paused ? 'Paused' : 'In progress'}</Txt>
            </View>
          </View>
          <RouteMap route={path} center={here || me} me={hasPath ? null : me} live height={null} style={styles.map} />
          <View style={styles.tiles}>
            <StatTile label="Steps" value={live.steps.toLocaleString('en-IN')} />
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
            {live.gps ? 'Your route is drawn in green, also with the screen off. ' : 'Allow location to draw your route on the map. '}
            {Platform.OS === 'ios' ? 'Shown on your lock screen.' : 'Shown in your notifications, with pause and finish.'}
          </Txt>
        </>
      ) : summary ? (
        <>
          {summary.route?.some((seg) => seg.length > 1) ? (
            <RouteMap route={summary.route} height={null} style={styles.map} />
          ) : (
            <View style={[styles.map, styles.noRoute]}>
              <Icon name={summary.kind === 'run' ? 'run' : 'walk'} size={30} />
              <Txt style={styles.foot}>Added to today&apos;s activity and streak.</Txt>
            </View>
          )}
          <View style={styles.tiles}>
            <StatTile label="Time" value={clock(summary.elapsedSec)} size={18} />
            <StatTile label="Distance" value={summary.km.toFixed(2)} unit="km" size={18} />
            <StatTile label="Burned" value={summary.kcal} unit="kcal" tone="lime" size={18} />
          </View>
          <View style={styles.tiles}>
            <StatTile label="Steps" value={summary.steps.toLocaleString('en-IN')} size={18} />
            <StatTile label="Pace" value={pace || '—'} unit={pace ? '/km' : null} size={18} />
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
            <Button style={{ flex: 1 }} height={44} title="Start another" variant="ghost" onPress={() => setSummary(null)} />
            <Button
              style={{ flex: 1 }}
              height={44}
              title="All walks & runs"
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
                  onPress={() => setKind(key)}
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
          <Button title={`Start ${CARDIO_KINDS[kind].label.toLowerCase()}`} loading={busy} onPress={start} />
          <PastCard past={past} onOpen={() => navigation.navigate('CardioHistory')} />
        </>
      )}
      <ShareRouteSheet visible={sharing} onClose={() => setSharing(false)} activity={summary} />
    </Screen>
  );
}

/** Last activity and the week's totals; opens the full history. */
function PastCard({ past, onOpen }) {
  const last = past[0];
  const week = cardioTotals(past.filter((a) => a.startedAt >= Date.now() - 7 * 86400000));
  return (
    <ListCard>
      <ListRow
        title="My walks & runs"
        subtitle={
          last
            ? `This week ${week.km.toFixed(1)} km · ${Math.round(week.kcal)} kcal · last ${last.label.toLowerCase()} ${last.km.toFixed(2)} km`
            : 'Each finished walk or run is saved here with its route'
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
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  choiceOn: { backgroundColor: colors.ink },
  choiceText: { fontSize: 17, fontWeight: '600' },
  mapNote: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 14 },
  mapNoteBox: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  mapNoteText: { fontSize: 13, fontWeight: '600' },
});
