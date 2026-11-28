import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Heading, Icon, ListCard, ListRow, Screen, StatTile, TopBar, Txt } from '../../components/ui';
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
  startCardio,
} from '../../services/cardioLiveService';
import { askLocation, currentRoute, hereNow, onRouteChange, watchHere } from '../../services/routeTracker';
import RouteMap from '../../components/health/RouteMap';
import ShareRouteSheet from '../../components/health/ShareRouteSheet';
import { maybeAskForRating } from '../../services/rateApp';

/**
 * Start a walk or run: live time, steps, distance and calories here and in a
 * notification (Live Activity on iPhone). Finishing saves it to today's workouts.
 */
export default function CardioScreen({ navigation, route }) {
  const [kind, setKind] = useState(route?.params?.kind || 'walk');
  const [live, setLive] = useState({ active: false });
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState([]);
  const [here, setHere] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [onMap, setOnMap] = useState(false);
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

  // Live "you are here" dot while choosing walk / run (stops once a session starts).
  const idle = !live.active && !summary;
  useEffect(() => {
    if (!idle) return undefined;
    setMe(undefined);
    return watchHere(setMe);
  }, [idle, watchTry]);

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
          if (done?.elapsedSec >= 300) setTimeout(() => maybeAskForRating(), 1500);
          setBusy(false);
        },
      },
    ]);

  const title = live.active ? live.label : summary ? `${summary.label} saved` : 'Walk or run';

  return (
    <Screen
      scrollEnabled={!onMap}
      header={<TopBar onBack={() => navigation.goBack()} title={live.active ? title : undefined} />}
    >
      {live.active ? (
        <>
          <View style={styles.hero}>
            <View style={[styles.badge, live.paused && { backgroundColor: colors.surface2 }]}>
              <Icon name={live.kind === 'run' ? 'run' : 'walk'} size={18} />
              <Txt style={styles.badgeText}>{live.paused ? 'Paused' : 'In progress'}</Txt>
            </View>
            <Txt style={styles.clock} accessibilityLabel={`Time ${clock(live.elapsedSec)}`}>
              {clock(live.elapsedSec)}
            </Txt>
          </View>
          <RouteMap onTouching={setOnMap} route={path} center={here} live height={230} />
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
            {Platform.OS === 'ios'
              ? 'Shown on your lock screen.'
              : 'Shown in your notifications, with pause and finish.'}
          </Txt>
        </>
      ) : summary ? (
        <>
          <Heading title={title} subtitle="Added to today's activity and streak." />
          {summary.route?.length ? <RouteMap onTouching={setOnMap} route={summary.route} height={240} /> : null}
          <Card style={styles.summary}>
            <SummaryRow label="Time" value={clock(summary.elapsedSec)} />
            <SummaryRow label="Steps" value={summary.steps.toLocaleString('en-IN')} />
            <SummaryRow label="Distance" value={`${summary.km.toFixed(2)} km`} />
            {summary.paceSec ? (
              <SummaryRow label="Pace" value={`${Math.floor(summary.paceSec / 60)}:${String(summary.paceSec % 60).padStart(2, '0')} /km`} />
            ) : null}
            <SummaryRow label="Calories" value={`${summary.kcal} kcal`} last />
          </Card>
          <Button title="Share or save image" variant="secondary" icon="camera" onPress={() => setSharing(true)} />
          <Button title="Done" onPress={() => navigation.goBack()} />
          <Button title="Start another" variant="ghost" onPress={() => setSummary(null)} />
          <Button title="All my walks & runs" variant="ghost" onPress={() => navigation.navigate('CardioHistory')} />
        </>
      ) : (
        <>
          <Heading title="Walk or run" subtitle="Your route on the map, with time, steps and calories." />
          <View>
            <RouteMap onTouching={setOnMap} route={[]} center={here || me} me={me} live height={220} />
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
                  <View style={styles.mapNoteBox}>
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
                  <Icon name={k.icon} size={30} color={on ? colors.onInk : colors.label} />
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

function SummaryRow({ label, value, last }) {
  return (
    <View style={[styles.sumRow, !last && styles.sumSep]}>
      <Txt style={styles.sumLabel}>{label}</Txt>
      <Txt style={styles.sumValue}>{value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.lime,
  },
  badgeText: { fontSize: 13, fontWeight: '600' },
  clock: { fontSize: 64, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  tiles: { flexDirection: 'row', gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  foot: { fontSize: 12, color: colors.label3, textAlign: 'center', marginHorizontal: 16 },
  choice: {
    flex: 1,
    height: 128,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  choiceOn: { backgroundColor: colors.ink },
  choiceText: { fontSize: 17, fontWeight: '600' },
  summary: { paddingVertical: 4 },
  mapNote: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 14 },
  mapNoteBox: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  mapNoteText: { fontSize: 13, fontWeight: '600' },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  sumSep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.sep },
  sumLabel: { fontSize: 15, color: colors.label2 },
  sumValue: { fontSize: 15, fontWeight: '600' },
});
