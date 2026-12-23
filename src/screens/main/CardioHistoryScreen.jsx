import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Button, Card, Icon, Screen, Segmented, StatTile, TopBar, Txt } from '../../components/ui';
import { colors } from '../../theme/opengym';
import RouteMap, { ROUTE_GREEN } from '../../components/health/RouteMap';
import ShareRouteSheet, { routePath } from '../../components/health/ShareRouteSheet';
import { clock } from '../../services/cardioLiveService';
import CardioAnalysisView from '../../components/health/CardioAnalysisView';
import { cardioTotals, deleteCardio, getCardio, getCardioHistory, onCardioHistoryChange, syncCardio } from '../../services/cardioHistory';

const THUMB = 56;
const pace = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} /km` : null);
const dayLabel = (ts) =>
  new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeLabel = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const hours = (sec) => {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
};

const RANGES = [
  { value: 'week', label: 'Week', days: 7 },
  { value: 'month', label: 'Month', days: 30 },
  { value: 'all', label: 'All', days: null },
];

/** The route's shape as a small green line (no map) for the list. */
function RouteThumb({ route, kind }) {
  const shape = useMemo(() => routePath(route, { x: 6, y: 6, w: THUMB - 12, h: THUMB - 12 }), [route]);
  return (
    <View style={styles.thumb}>
      {shape ? (
        <Svg width={THUMB} height={THUMB}>
          <Path d={shape.d} stroke={ROUTE_GREEN} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      ) : (
        <Icon name={kindIcon(kind)} size={24} />
      )}
    </View>
  );
}

export const kindIcon = (kind) => ({ run: 'run', cycle: 'cycle' }[kind] || 'walk');

/** Every walk, run and ride, newest first, with totals for the week / month. */
export default function CardioHistoryScreen({ navigation }) {
  const [list, setList] = useState(null);
  const [range, setRange] = useState('month');
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await syncCardio({ force: true }).catch(() => {});
    setRefreshing(false);
  };

  useEffect(() => {
    getCardioHistory().then(setList);
    return onCardioHistoryChange((l) => setList([...l]));
  }, []);

  const days = RANGES.find((r) => r.value === range)?.days;
  const inRange = useMemo(
    () => (list || []).filter((a) => !days || a.startedAt >= Date.now() - days * 86400000),
    [list, days],
  );
  const t = cardioTotals(inRange);

  return (
    <Screen
      header={<TopBar onBack={() => navigation.goBack()} title="Walks, runs & rides" />}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {list === null ? (
        <ActivityIndicator color={colors.label2} />
      ) : !list.length ? (
        <Card style={styles.empty}>
          <Icon name="walk" size={28} />
          <Txt style={styles.emptyTitle}>No walks, runs or rides yet</Txt>
          <Txt style={styles.emptyText}>
            Each one you finish is saved here with its route, kilometre splits, rests, time and calories.
          </Txt>
          <Button title="Start a walk, run or ride" onPress={() => navigation.navigate('Cardio')} />
        </Card>
      ) : (
        <>
          <Segmented options={RANGES} value={range} onChange={setRange} stretch />
          <View style={styles.tiles}>
            <StatTile label="Distance" value={t.km.toFixed(1)} unit="km" />
            <StatTile label="Time" value={hours(t.sec)} />
            <StatTile label="Burned" value={Math.round(t.kcal).toLocaleString('en-IN')} unit="kcal" tone="lime" />
          </View>
          <Txt style={styles.count}>
            {t.count} {t.count === 1 ? 'activity' : 'activities'}
            {t.steps ? ` · ${t.steps.toLocaleString('en-IN')} steps` : ''}
          </Txt>
          <Card padding={0} style={{ overflow: 'hidden' }}>
            {inRange.map((a, i) => (
              <Pressable
                key={a.id}
                onPress={() => navigation.navigate('CardioDetail', { id: a.id })}
                style={({ pressed }) => [styles.row, i < inRange.length - 1 && styles.sep, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel={`${a.label}, ${dayLabel(a.startedAt)}, ${a.km.toFixed(2)} kilometres`}
              >
                <RouteThumb route={a.route} kind={a.kind} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt style={styles.rowTitle}>
                    {a.label} · {a.km.toFixed(2)} km
                    {a.race?.reached ? `  ·  ${a.race.label} ✓` : ''}
                  </Txt>
                  <Txt style={styles.rowMeta}>
                    {clock(a.elapsedSec)} · {a.kcal} kcal{a.steps ? ` · ${a.steps.toLocaleString('en-IN')} steps` : ''}
                  </Txt>
                  <Txt style={styles.rowDate}>
                    {dayLabel(a.startedAt)} · {timeLabel(a.startedAt)}
                  </Txt>
                </View>
                <Icon name="chevron" size={16} color={colors.label3} />
              </Pressable>
            ))}
            {!inRange.length ? <Txt style={[styles.rowMeta, { padding: 20, textAlign: 'center' }]}>Nothing in this period.</Txt> : null}
          </Card>
        </>
      )}
    </Screen>
  );
}

/** One past walk / run: the route on the map, its numbers, and share / save as an image. */
export function CardioDetailScreen({ navigation, route }) {
  const id = route?.params?.id;
  const [a, setA] = useState(undefined);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    getCardio(id).then(setA);
  }, [id]);

  const remove = useCallback(
    () =>
      Alert.alert('Delete this activity?', 'It is removed from your history on all your devices.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteCardio(id);
            navigation.goBack();
          },
        },
      ]),
    [id, navigation],
  );

  if (a === undefined) {
    return (
      <Screen header={<TopBar onBack={() => navigation.goBack()} />}>
        <ActivityIndicator color={colors.label2} />
      </Screen>
    );
  }
  if (!a) {
    return (
      <Screen header={<TopBar onBack={() => navigation.goBack()} />}>
        <Txt style={styles.emptyText}>This activity is no longer saved.</Txt>
      </Screen>
    );
  }

  const hasRoute = (a.route || []).some((s) => s.length > 1);
  const p = pace(a.paceSec);
  const ride = a.kind === 'cycle';
  const kmh = a.elapsedSec > 0 ? (a.km / (a.elapsedSec / 3600)).toFixed(1) : '—';
  // The map sits above the scrolling part, so dragging it always pans the map.
  const mapH = Math.round(Dimensions.get('window').height * 0.36);

  return (
    <Screen
      scroll={false}
      contentStyle={styles.detailContent}
      header={
        <TopBar
          onBack={() => navigation.goBack()}
          title={a.label}
          right={
            <Pressable onPress={remove} hitSlop={10} accessibilityLabel="Delete activity" style={{ padding: 6 }}>
              <Icon name="trash" size={20} color={colors.red} />
            </Pressable>
          }
        />
      }
    >
      <Txt style={styles.detailDate}>
        {dayLabel(a.startedAt)} · {timeLabel(a.startedAt)}
      </Txt>
      {hasRoute ? (
        <RouteMap route={a.route} stops={a.analysis?.stops} height={mapH} />
      ) : (
        <Card style={[styles.noMap, { height: mapH }]}>
          <Icon name={kindIcon(a.kind)} size={26} />
          <Txt style={styles.rowMeta}>No route was recorded for this one.</Txt>
        </Card>
      )}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <View style={styles.tiles}>
          <StatTile label="Time" value={clock(a.elapsedSec)} size={18} />
          <StatTile label="Distance" value={a.km.toFixed(2)} unit="km" size={18} />
          <StatTile label="Burned" value={a.kcal} unit="kcal" tone="lime" size={18} />
        </View>
        <View style={styles.tiles}>
          {ride ? (
            <StatTile label="Avg speed" value={kmh} unit="km/h" size={18} />
          ) : (
            <StatTile label="Steps" value={a.steps ? a.steps.toLocaleString('en-IN') : '—'} size={18} />
          )}
          <StatTile label="Pace" value={p ? p.replace(' /km', '') : '—'} unit={p ? '/km' : null} size={18} />
        </View>
        <CardioAnalysisView activity={a} />
        <Button title="Share or save image" icon="share" onPress={() => setSharing(true)} />
      </ScrollView>
      <ShareRouteSheet visible={sharing} onClose={() => setSharing(false)} activity={a} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 14, color: colors.label2, textAlign: 'center', lineHeight: 20 },
  tiles: { flexDirection: 'row', gap: 10 },
  count: { fontSize: 13, color: colors.label2, marginHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.sep },
  thumb: { width: THUMB, height: THUMB, borderRadius: 14, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  rowMeta: { fontSize: 13, color: colors.label2 },
  rowDate: { fontSize: 12, color: colors.label3 },
  detailDate: { fontSize: 14, color: colors.label2, marginHorizontal: 4 },
  detailMap: { flex: 1, minHeight: 240 },
  detailContent: { paddingTop: 8, gap: 12 },
  noMap: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  sumLabel: { fontSize: 15, color: colors.label2 },
  sumValue: { fontSize: 15, fontWeight: '600' },
});
