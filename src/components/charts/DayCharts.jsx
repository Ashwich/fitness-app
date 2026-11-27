import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { Txt } from '../ui';
import { colors } from '../../theme/opengym';
import { getHeartRateDay, getSleepNight } from '../../services/healthStore';

export const hm = (min) => {
  if (min == null) return '—';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h}h ${m}m` : `${m}m`;
};
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Fetch something for one day; keeps the last result while the next loads. */
function useDayData(fetcher, day) {
  const [state, setState] = useState({ loading: true, data: null });
  const key = day ? day.toDateString() : '';
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    fetcher(day)
      .catch(() => null)
      .then((data) => live && setState({ loading: false, data }));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

/** Heart rate across one day: line of 5-minute averages on a midnight→midnight axis. */
export function HeartRateLine({ series, min, max, height = 120 }) {
  const [w, setW] = useState(0);
  if (!series?.length) return null;
  const lo = Math.max(30, min - 10);
  const hi = max + 10;
  const day0 = new Date(series[0].t);
  day0.setHours(0, 0, 0, 0);
  const span = 24 * 3600000;
  const x = (t) => ((t - day0.getTime()) / span) * w;
  const y = (b) => height - ((b - lo) / (hi - lo)) * height;
  // Break the line where there's a gap of more than 30 minutes (watch off-wrist).
  const runs = [];
  series.forEach((p, i) => {
    if (i === 0 || p.t - series[i - 1].t > 30 * 60000) runs.push([]);
    runs[runs.length - 1].push(`${x(p.t).toFixed(1)},${y(p.bpm).toFixed(1)}`);
  });
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? (
        <Svg width={w} height={height}>
          {[0.25, 0.5, 0.75].map((f) => (
            <Line key={f} x1={0} x2={w} y1={height * f} y2={height * f} stroke={colors.sep} strokeWidth={1} />
          ))}
          {runs.map((pts, i) =>
            pts.length > 1 ? (
              <Polyline key={i} points={pts.join(' ')} fill="none" stroke={colors.red} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ) : null,
          )}
        </Svg>
      ) : (
        <View style={{ height }} />
      )}
      <View style={styles.axis}>
        {['12am', '6am', '12pm', '6pm', '12am'].map((l, i) => (
          <Txt key={i} style={styles.axisLabel}>
            {l}
          </Txt>
        ))}
      </View>
    </View>
  );
}

export function Totals({ items, unit }) {
  return (
    <View style={styles.totals}>
      {items.map(([l, v], i) => (
        <View key={l} style={[styles.totalCell, i > 0 && styles.totalDivider]}>
          <Txt style={styles.cap}>{l}</Txt>
          <Txt style={styles.totalValue}>
            {v ?? '—'}
            {v != null && unit ? <Txt style={styles.cap}> {unit}</Txt> : null}
          </Txt>
        </View>
      ))}
    </View>
  );
}

const Empty = ({ loading }) => (
  <View style={styles.empty}>
    {loading ? <ActivityIndicator color={colors.label2} /> : <Txt style={styles.cap}>No data</Txt>}
  </View>
);

export function HeartRateDay({ day }) {
  const { loading, data: hr } = useDayData(getHeartRateDay, day);
  if (!hr) return <Empty loading={loading} />;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 2 }}>
        <Txt style={styles.headValue}>
          {hr.min}–{hr.max}
          <Txt style={styles.headUnit}> bpm</Txt>
        </Txt>
        <Txt style={styles.cap}>Range</Txt>
      </View>
      <HeartRateLine series={hr.series} min={hr.min} max={hr.max} />
      <Totals
        unit="bpm"
        items={[
          ['Lowest', hr.min],
          ['Average', hr.avg],
          ['Highest', hr.max],
        ]}
      />
    </View>
  );
}

export function SleepDay({ day }) {
  const { loading, data: night } = useDayData(getSleepNight, day);
  if (!night) return <Empty loading={loading} />;
  const staged = night.deepMin + night.lightMin + night.remMin > 0;
  const parts = [
    ['Deep', night.deepMin, colors.ink],
    ['Light', night.lightMin, colors.bar],
    ['REM', night.remMin, colors.lime],
    ['Awake', night.awakeMin, colors.redSoft],
  ];
  const total = parts.reduce((t, p) => t + p[1], 0) || 1;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 2 }}>
        <Txt style={styles.headValue}>{hm(night.asleepMin)}</Txt>
        <Txt style={styles.cap}>
          {clock(night.start)} – {clock(night.end)}
        </Txt>
      </View>
      {staged ? (
        <>
          <View style={styles.stageBar}>
            {parts.map(([l, v, c]) => (v > 0 ? <View key={l} style={{ flex: v / total, backgroundColor: c }} /> : null))}
          </View>
          <View style={styles.stages}>
            {parts.map(([l, v, c]) => (
              <View key={l} style={styles.stage}>
                <View style={[styles.stageDot, { backgroundColor: c }]} />
                <Txt style={styles.cap}>{l}</Txt>
                <Txt style={styles.stageValue}>{hm(v)}</Txt>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisLabel: { fontSize: 11, color: colors.label3 },
  totals: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.sep, paddingTop: 14 },
  totalCell: { flex: 1, gap: 2 },
  totalDivider: { paddingLeft: 14, borderLeftWidth: 1, borderLeftColor: colors.sep },
  cap: { fontSize: 12, color: colors.label2 },
  totalValue: { fontSize: 20, fontWeight: '600' },
  headValue: { fontSize: 34, lineHeight: 40, fontWeight: '600', letterSpacing: -1 },
  headUnit: { fontSize: 15, fontWeight: '500', color: colors.label2, letterSpacing: 0 },
  empty: { height: 150, alignItems: 'center', justifyContent: 'center' },
  stageBar: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: colors.surface3 },
  stages: { flexDirection: 'row', justifyContent: 'space-between' },
  stage: { gap: 4 },
  stageDot: { width: 10, height: 10, borderRadius: 5 },
  stageValue: { fontSize: 15, fontWeight: '600' },
});
