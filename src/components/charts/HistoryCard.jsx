import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Card, Icon, Segmented, Txt } from '../ui';
import { colors } from '../../theme/opengym';
import { toLocalISODate } from '../../utils/date';

const RANGE_LABELS = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' };
const CHART_H = 150;

const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const fromISO = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const short = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const monthYear = (d) => d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

/** The window shown for a range, `offset` periods back from now (0 = current). */
export function periodOf(range, offset = 0) {
  const today = startOfDay(new Date());
  if (range === 'day') {
    const start = addDays(today, offset);
    return { start, end: addDays(start, 1) };
  }
  if (range === 'week' || range === 'month') {
    const len = range === 'week' ? 7 : 30;
    const last = addDays(today, offset * len);
    return { start: addDays(last, -(len - 1)), end: addDays(last, 1) };
  }
  // year: the 12 calendar months ending with this month
  const start = new Date(today.getFullYear(), today.getMonth() - 11 + offset * 12, 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1 + offset * 12, 1);
  return { start, end };
}

export function periodTitle(range, offset, { start, end }) {
  if (range === 'day') {
    if (offset === 0) return 'Today';
    if (offset === -1) return 'Yesterday';
    return start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  if (range === 'year') return `${monthYear(start)} – ${monthYear(addDays(end, -1))}`;
  if (offset === 0) return range === 'week' ? 'Last 7 days' : 'Last 30 days';
  return `${short(start)} – ${short(addDays(end, -1))}`;
}

const mean = (xs) => (xs.length ? xs.reduce((t, v) => t + v, 0) / xs.length : null);

/** Daily points → the bars on screen (one per day, or one per month for a year). */
function bucketsOf(range, days, { start }) {
  if (range !== 'year') {
    return days.map((d) => {
      const date = fromISO(d.date);
      return {
        key: d.date,
        value: d.value,
        label: range === 'week' ? date.toLocaleDateString('en-GB', { weekday: 'narrow' }) : '',
        title: date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
      };
    });
  }
  return Array.from({ length: 12 }, (_, i) => {
    const m = new Date(start.getFullYear(), start.getMonth() + i, 1);
    const prefix = toLocalISODate(m).slice(0, 7);
    const vals = days.filter((d) => d.date.startsWith(prefix) && d.value != null).map((d) => d.value);
    return {
      key: prefix,
      value: vals.length ? mean(vals) : null,
      label: m.toLocaleDateString('en-GB', { month: 'narrow' }),
      title: `${monthYear(m)} · daily avg`,
    };
  });
}

/**
 * History for one metric: Day / Week / Month / Year, arrows to step back in time,
 * tap a bar to read that day (or month).
 *
 * props:
 *  load(start, end)  → Promise<[{ date: 'YYYY-MM-DD', value | null }]>, one per day
 *  ranges            e.g. ['day', 'week', 'month', 'year']
 *  renderDay(date)   content for the Day range (charts for a single day)
 *  format(v)         value → text;  unit: text after the value
 *  chart             'bar' | 'line'
 *  floor             'auto' (fit to data) or a number the bars grow from (default 0)
 *  goal              draws a dashed goal line
 *  headline          'avg' | 'latest' | 'total' (what shows when no bar is selected)
 *  stats             [['Label', 'min' | 'max' | 'avg' | 'total' | 'change']]
 *  reloadKey         change it to refetch (e.g. after logging a new value)
 */
export default function HistoryCard({
  load,
  ranges = ['week', 'month', 'year'],
  initialRange,
  renderDay,
  format = (v) => String(Math.round(v)),
  unit = '',
  chart = 'bar',
  floor = 0,
  goal,
  headline = 'avg',
  stats = [],
  reloadKey,
}) {
  const [range, setRange] = useState(initialRange || ranges[0]);
  const [offset, setOffset] = useState(0);
  const [days, setDays] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const seq = useRef(0);

  const period = useMemo(() => periodOf(range, offset), [range, offset]);

  useEffect(() => {
    setSelected(null);
    if (range === 'day') return;
    const id = ++seq.current;
    setLoading(true);
    Promise.resolve(load(period.start, period.end))
      .catch(() => null)
      .then((res) => {
        if (id !== seq.current) return;
        setDays(res || []);
        setLoading(false);
      });
  }, [range, offset, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchRange = (r) => {
    setRange(r);
    setOffset(0);
    setDays(null);
  };

  const list = days || [];
  const buckets = range === 'day' ? [] : bucketsOf(range, list, period);
  const values = list.map((d) => d.value).filter((v) => v != null);
  const summary = {
    avg: mean(values),
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    total: values.length ? values.reduce((t, v) => t + v, 0) : null,
    latest: values.length ? values[values.length - 1] : null,
    change: values.length > 1 ? values[values.length - 1] - values[0] : null,
  };
  const gap = range === 'month' ? 3 : range === 'year' ? 6 : 10;
  const pick = selected != null ? buckets[selected] : null;
  const headValue = pick ? pick.value : summary[headline];
  const headCaption = pick
    ? pick.title
    : { avg: 'Daily average', latest: 'Latest', total: 'Total' }[headline];

  return (
    <Card style={{ gap: 16 }}>
      {ranges.length > 1 ? (
        <Segmented
          inset
          stretch
          value={range}
          onChange={switchRange}
          options={ranges.map((r) => ({ value: r, label: RANGE_LABELS[r] }))}
        />
      ) : null}

      <View style={styles.periodRow}>
        <Pressable
          onPress={() => setOffset((o) => o - 1)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Previous period"
          style={styles.arrow}
        >
          <Icon name="back" size={18} strokeWidth={2} />
        </Pressable>
        <Txt style={styles.periodTitle}>{periodTitle(range, offset, period)}</Txt>
        <Pressable
          onPress={() => setOffset((o) => Math.min(0, o + 1))}
          disabled={offset === 0}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Next period"
          style={[styles.arrow, offset === 0 && { opacity: 0.3 }]}
        >
          <Icon name="chevron" size={18} strokeWidth={2} />
        </Pressable>
      </View>

      {range === 'day' ? (
        renderDay?.(period.start)
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <Txt style={styles.headValue}>
              {headValue != null ? format(headValue) : '—'}
              {headValue != null && unit ? <Txt style={styles.headUnit}> {unit}</Txt> : null}
            </Txt>
            <Txt style={styles.caption}>{headCaption}</Txt>
          </View>

          <View style={{ height: CHART_H }}>
            {loading && !days ? (
              <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.label2} />
            ) : !values.length ? (
              <View style={[StyleSheet.absoluteFill, styles.center]}>
                <Txt style={styles.caption}>No data</Txt>
              </View>
            ) : chart === 'line' ? (
              <LineChart buckets={buckets} selected={selected} onSelect={setSelected} />
            ) : (
              <BarChart buckets={buckets} selected={selected} onSelect={setSelected} floor={floor} goal={goal} gap={gap} />
            )}
            {loading && days ? <ActivityIndicator style={styles.cornerSpinner} size="small" color={colors.label3} /> : null}
          </View>

          <View style={[styles.labels, range !== 'month' && chart === 'bar' && { gap }]}>
            {range === 'month' ? (
              <>
                <Txt style={styles.axis}>{short(period.start)}</Txt>
                <Txt style={styles.axis}>{short(addDays(period.end, -1))}</Txt>
              </>
            ) : (
              buckets.map((b, i) => (
                <Txt key={b.key} style={[styles.axis, styles.axisCell, selected === i && styles.axisOn]}>
                  {b.label}
                </Txt>
              ))
            )}
          </View>

          {stats.length ? (
            <View style={styles.totals}>
              {stats.map(([label, kind], i) => {
                const v = summary[kind];
                let text = v != null ? format(v) : '—';
                if (kind === 'change' && v != null) text = `${v > 0 ? '+' : v < 0 ? '−' : ''}${format(Math.abs(v))}`;
                return (
                  <View key={label} style={[styles.totalCell, i > 0 && styles.totalDivider]}>
                    <Txt style={styles.cap}>{label}</Txt>
                    <Txt style={styles.totalValue}>
                      {text}
                      {v != null && unit ? <Txt style={styles.cap}> {unit}</Txt> : null}
                    </Txt>
                  </View>
                );
              })}
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
}

function scaleOf(vals, floor, goal) {
  const hi = Math.max(...vals, goal || 0);
  let lo = typeof floor === 'number' ? floor : 0;
  if (floor === 'auto') {
    const min = Math.min(...vals);
    const spread = Math.max(hi - min, 4);
    lo = Math.max(0, min - spread * 0.6);
  }
  const top = hi + (hi - lo) * 0.08;
  return (v) => Math.max(0, Math.min(1, (v - lo) / (top - lo || 1)));
}

function BarChart({ buckets, selected, onSelect, floor, goal, gap }) {
  const vals = buckets.map((b) => b.value).filter((v) => v != null);
  const f = scaleOf(vals, floor, goal);
  const lastWithData = buckets.reduce((k, b, i) => (b.value != null ? i : k), -1);
  return (
    <View style={[styles.bars, { gap }]}>
      {goal ? <View style={[styles.goalLine, { bottom: f(goal) * CHART_H }]} /> : null}
      {buckets.map((b, i) => {
        const on = selected === i || (selected == null && i === lastWithData);
        return (
          <Pressable
            key={b.key}
            onPress={() => onSelect(selected === i ? null : i)}
            accessibilityRole="button"
            accessibilityLabel={b.title}
            style={styles.barCol}
          >
            <View
              style={{
                height: b.value != null ? Math.max(6, f(b.value) * CHART_H) : 4,
                borderRadius: gap <= 3 ? 3 : 8,
                backgroundColor: b.value == null ? colors.surface3 : on ? colors.ink : colors.bar,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

function LineChart({ buckets, selected, onSelect }) {
  const [w, setW] = useState(0);
  const vals = buckets.map((b) => b.value).filter((v) => v != null);
  const f = scaleOf(vals, 'auto');
  const pad = 8;
  const n = buckets.length;
  const x = (i) => ((i + 0.5) / n) * w;
  const y = (v) => pad + (1 - f(v)) * (CHART_H - pad * 2);
  const pts = buckets.map((b, i) => (b.value != null ? [x(i), y(b.value), i] : null)).filter(Boolean);
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? (
        <Svg width={w} height={CHART_H}>
          {[0.25, 0.5, 0.75].map((g) => (
            <Line key={g} x1={0} x2={w} y1={CHART_H * g} y2={CHART_H * g} stroke={colors.sep} strokeWidth={1} />
          ))}
          {pts.length > 1 ? (
            <Polyline
              points={pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}
              fill="none"
              stroke={colors.ink}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {pts.map(([px, py, i], k) => {
            const on = selected === i || (selected == null && k === pts.length - 1);
            return (
              <Circle
                key={i}
                cx={px}
                cy={py}
                r={on ? 6 : 3.5}
                fill={on ? colors.lime : colors.ink}
                stroke={colors.ink}
                strokeWidth={on ? 2 : 0}
              />
            );
          })}
        </Svg>
      ) : null}
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
        {buckets.map((b, i) => (
          <Pressable
            key={b.key}
            style={{ flex: 1 }}
            onPress={() => b.value != null && onSelect(selected === i ? null : i)}
            accessibilityRole="button"
            accessibilityLabel={b.title}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  periodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodTitle: { fontSize: 15, fontWeight: '600' },
  headValue: { fontSize: 34, lineHeight: 40, fontWeight: '600', letterSpacing: -1 },
  headUnit: { fontSize: 15, fontWeight: '500', color: colors.label2, letterSpacing: 0 },
  caption: { fontSize: 13, color: colors.label2 },
  center: { alignItems: 'center', justifyContent: 'center' },
  cornerSpinner: { position: 'absolute', top: 0, right: 0 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end' },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.ring },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  axis: { fontSize: 11, color: colors.label3 },
  axisCell: { flex: 1, textAlign: 'center' },
  axisOn: { color: colors.label, fontWeight: '600' },
  totals: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.sep, paddingTop: 14 },
  totalCell: { flex: 1, gap: 2 },
  totalDivider: { paddingLeft: 14, borderLeftWidth: 1, borderLeftColor: colors.sep },
  cap: { fontSize: 12, color: colors.label2 },
  totalValue: { fontSize: 20, fontWeight: '600' },
});
