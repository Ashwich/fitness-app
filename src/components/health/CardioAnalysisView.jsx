import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Icon, Segmented, StatTile, Txt } from '../ui';
import { colors } from '../../theme/opengym';
import { clock } from '../../services/cardioLiveService';
import { durationText, paceText } from '../../services/cardioAnalysis';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'splits', label: 'Splits' },
  { value: 'rests', label: 'Rests' },
];

const kmText = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m % 1000 ? 2 : 0)} km` : `${Math.round(m)} m`);
const speedOf = (paceSec) => (paceSec ? (3600 / paceSec).toFixed(1) : '—');
const clockAt = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/**
 * The detailed look at a finished walk / run / ride: time moving vs. resting vs. paused,
 * pace (or speed for a ride) for every kilometre with the fastest and slowest marked, and
 * each rest with when, where along the route and how long.
 */
export default function CardioAnalysisView({ activity }) {
  const [tab, setTab] = useState('overview');
  const a = activity || {};
  const x = a.analysis;
  const ride = a.kind === 'cycle';

  if (!x) {
    return (
      <Card style={styles.empty}>
        <Icon name="info" size={22} />
        <Txt style={styles.emptyText}>
          {(a.route || []).some((s) => s.length > 1)
            ? 'Kilometre splits and rests are worked out for walks, runs and rides recorded with this version of Fitsera.'
            : 'Allow location during a walk, run or ride to see kilometre splits and rests.'}
        </Txt>
      </Card>
    );
  }

  const minPace = Math.min(...x.splits.map((s) => s.paceSec || Infinity));
  const total = Math.max(1, x.movingSec + x.restSec + x.pausedSec);

  return (
    <View style={{ gap: 12 }}>
      <Segmented options={TABS} value={tab} onChange={setTab} stretch />

      {tab === 'overview' ? (
        <>
          {a.race ? <RaceCard race={a.race} /> : null}
          <View style={styles.tiles}>
            <StatTile label="Moving" value={clock(x.movingSec)} size={18} />
            <StatTile label="Resting" value={clock(x.restSec)} size={18} />
            <StatTile label="Paused" value={clock(x.pausedSec)} size={18} />
          </View>
          {/* Where the time went, as one bar. */}
          <View style={styles.bar} accessibilityLabel={`Moving ${durationText(x.movingSec)}, resting ${durationText(x.restSec)}, paused ${durationText(x.pausedSec)}`}>
            <View style={{ flex: x.movingSec / total, backgroundColor: colors.ink }} />
            <View style={{ flex: x.restSec / total, backgroundColor: colors.orange || '#F59E0B' }} />
            <View style={{ flex: x.pausedSec / total, backgroundColor: colors.surface3 }} />
          </View>
          <View style={styles.legend}>
            <Legend color={colors.ink} text="Moving" />
            <Legend color={colors.orange || '#F59E0B'} text="Resting (stood still)" />
            <Legend color={colors.surface3} text="Paused" />
          </View>
          <View style={styles.tiles}>
            {ride ? (
              <StatTile label="Avg speed" value={String(x.avgKmh)} unit="km/h" size={18} />
            ) : (
              <StatTile label="Moving pace" value={paceText(x.movingPaceSec)} unit="/km" size={18} />
            )}
            <StatTile label="Top speed" value={String(x.maxKmh)} unit="km/h" size={18} />
            <StatTile label="Climb" value={String(x.climbM)} unit="m" size={18} />
          </View>
          {x.fastest ? (
            <View style={styles.tiles}>
              <StatTile
                label="Fastest km"
                value={`Km ${x.fastest}`}
                note={ride ? `${speedOf(x.splits[x.fastest - 1]?.paceSec)} km/h` : `${paceText(x.splits[x.fastest - 1]?.paceSec)} /km`}
                tone="lime"
                size={18}
              />
              {x.slowest ? (
                <StatTile
                  label="Slowest km"
                  value={`Km ${x.slowest}`}
                  note={ride ? `${speedOf(x.splits[x.slowest - 1]?.paceSec)} km/h` : `${paceText(x.splits[x.slowest - 1]?.paceSec)} /km`}
                  size={18}
                />
              ) : null}
            </View>
          ) : null}
          <Txt style={styles.note}>
            Resting is time you stood still for 20 seconds or more (at a signal, catching your breath). Paused is time
            with the Pause button. Moving {ride ? 'speed' : 'pace'} leaves both out.
          </Txt>
        </>
      ) : null}

      {tab === 'splits' ? (
        <Card padding={0} style={{ overflow: 'hidden' }}>
          <View style={[styles.splitRow, styles.splitHead]}>
            <Txt style={[styles.colKm, styles.head]}>KM</Txt>
            <Txt style={[styles.colPace, styles.head]}>{ride ? 'KM/H' : 'PACE'}</Txt>
            <View style={{ flex: 1 }} />
            <Txt style={[styles.colTime, styles.head]}>TIME</Txt>
          </View>
          {x.splits.map((s, i) => {
            const fast = s.n === x.fastest;
            const slow = s.n === x.slowest;
            // Faster kilometres get a longer bar.
            const w = s.paceSec ? Math.max(0.12, minPace / s.paceSec) : 0.12;
            return (
              <View key={s.n} style={[styles.splitRow, i < x.splits.length - 1 && styles.sep]}>
                <Txt style={styles.colKm}>{s.partial ? kmText(s.m) : s.n}</Txt>
                <Txt style={[styles.colPace, fast && { color: colors.green || '#16A34A' }, slow && { color: colors.red }]}>
                  {ride ? speedOf(s.paceSec) : paceText(s.paceSec)}
                </Txt>
                <View style={styles.splitBarTrack}>
                  <View
                    style={[
                      styles.splitBar,
                      { width: `${Math.round(w * 100)}%` },
                      fast && { backgroundColor: colors.lime },
                      slow && { backgroundColor: colors.surface3 },
                    ]}
                  />
                </View>
                <View style={styles.colTimeBox}>
                  <Txt style={styles.colTime}>{clock(s.sec)}</Txt>
                  {s.restSec >= 20 ? <Txt style={styles.restTag}>rest {durationText(s.restSec)}</Txt> : null}
                </View>
              </View>
            );
          })}
          {!x.splits.length ? <Txt style={[styles.note, { padding: 16 }]}>Less than a kilometre: no splits yet.</Txt> : null}
        </Card>
      ) : null}

      {tab === 'rests' ? (
        x.stops.length ? (
          <Card padding={0} style={{ overflow: 'hidden' }}>
            {x.stops.map((s, i) => (
              <View key={`${s.at}-${i}`} style={[styles.stopRow, i < x.stops.length - 1 && styles.sep]}>
                <View style={styles.stopIcon}>
                  <Icon name="timer" size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt style={styles.stopTitle}>Rested {durationText(s.sec)}</Txt>
                  <Txt style={styles.stopMeta}>
                    At {s.km.toFixed(2)} km · {clockAt(s.at)}
                  </Txt>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <Card style={styles.empty}>
            <Icon name="check" size={22} />
            <Txt style={styles.emptyText}>No rests: you kept moving the whole time.</Txt>
          </Card>
        )
      ) : null}
    </View>
  );
}

/** Distance goal: done (with the finish time) or how much was left. */
function RaceCard({ race }) {
  const done = race.reached;
  return (
    <Card tone={done ? 'lime' : 'white'} style={{ gap: 4 }}>
      <Txt style={styles.raceKicker}>{done ? 'Goal reached' : 'Distance goal'}</Txt>
      <Txt style={styles.raceTitle}>
        {race.label}
        {done && race.finishSec ? ` in ${clock(race.finishSec)}` : ''}
      </Txt>
      {!done ? <Txt style={styles.note}>Not reached this time. You can set it again on your next one.</Txt> : null}
    </Card>
  );
}

function Legend({ color, text }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Txt style={styles.note}>{text}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 10 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 22 },
  emptyText: { fontSize: 14, color: colors.label2, textAlign: 'center', lineHeight: 20 },
  bar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  note: { fontSize: 12, color: colors.label2, lineHeight: 17 },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  splitHead: { backgroundColor: colors.surface2, paddingVertical: 8 },
  head: { fontSize: 11, fontWeight: '700', color: colors.label2, letterSpacing: 0.6 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.sep },
  colKm: { width: 52, fontSize: 14, fontWeight: '700' },
  colPace: { width: 52, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  splitBarTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.surface2, overflow: 'hidden' },
  splitBar: { height: 10, borderRadius: 5, backgroundColor: colors.ink },
  colTimeBox: { width: 74, alignItems: 'flex-end' },
  colTime: { fontSize: 13, color: colors.label2, fontVariant: ['tabular-nums'], textAlign: 'right' },
  restTag: { fontSize: 10, color: colors.orange || '#B45309', fontWeight: '700' },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  stopIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  stopTitle: { fontSize: 15, fontWeight: '600' },
  stopMeta: { fontSize: 12, color: colors.label2 },
  raceKicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  raceTitle: { fontSize: 20, fontWeight: '800' },
});
