import { Screen, TopBar } from '../../components/ui';
import HistoryCard from '../../components/charts/HistoryCard';
import { HeartRateDay, SleepDay, hm } from '../../components/charts/DayCharts';
import { getDailyMetric } from '../../services/healthStore';
import { getSavedMetric } from '../../services/healthHistory';
import { toLocalISODate } from '../../utils/date';

/**
 * One value per day: what the phone / watch has now, and for days it doesn't have (older
 * than the store keeps, watch disconnected, new phone), what was saved to the account.
 */
async function loadMetric(key, start, end) {
  const [device, saved] = await Promise.all([
    getDailyMetric(key, start, end).catch(() => null),
    getSavedMetric(key, start).catch(() => ({})),
  ]);
  if (device) return device.map((d) => ({ date: d.date, value: d.value ?? saved[d.date] ?? null }));
  const today = toLocalISODate();
  const out = [];
  for (const d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    const date = toLocalISODate(d);
    out.push({ date, value: date <= today ? saved[date] ?? null : null });
  }
  return out;
}

/** Everything a metric's history page needs to know. */
export const METRICS = {
  heartRate: {
    title: 'Heart rate',
    unit: 'bpm',
    ranges: ['day', 'week', 'month', 'year'],
    renderDay: (day) => <HeartRateDay day={day} />,
    floor: 'auto',
    stats: [
      ['Lowest', 'min'],
      ['Highest', 'max'],
    ],
  },
  restingHr: {
    title: 'Resting heart rate',
    unit: 'bpm',
    floor: 'auto',
    stats: [
      ['Lowest', 'min'],
      ['Highest', 'max'],
    ],
  },
  hrv: {
    title: 'HRV',
    unit: 'ms',
    floor: 'auto',
    stats: [
      ['Lowest', 'min'],
      ['Highest', 'max'],
    ],
  },
  spo2: {
    title: 'Blood oxygen',
    unit: '%',
    floor: 'auto',
    stats: [
      ['Lowest', 'min'],
      ['Highest', 'max'],
    ],
  },
  sleep: {
    title: 'Sleep',
    unit: '',
    ranges: ['day', 'week', 'month', 'year'],
    initialRange: 'week',
    renderDay: (day) => <SleepDay day={day} />,
    format: hm,
    goal: 8 * 60,
    stats: [
      ['Shortest', 'min'],
      ['Longest', 'max'],
    ],
  },
};

export default function MetricScreen({ navigation, route }) {
  const key = route.params?.metric || 'heartRate';
  const m = METRICS[key];
  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title={m.title} />}>
      <HistoryCard
        load={(start, end) => loadMetric(key, start, end)}
        ranges={m.ranges || ['week', 'month', 'year']}
        initialRange={m.initialRange}
        renderDay={m.renderDay}
        format={m.format}
        unit={m.unit}
        floor={m.floor}
        goal={m.goal}
        stats={m.stats}
      />
    </Screen>
  );
}
