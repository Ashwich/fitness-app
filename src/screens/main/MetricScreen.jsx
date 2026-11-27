import { Screen, TopBar } from '../../components/ui';
import HistoryCard from '../../components/charts/HistoryCard';
import { HeartRateDay, SleepDay, hm } from '../../components/charts/DayCharts';
import { getDailyMetric } from '../../services/healthStore';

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
        load={(start, end) => getDailyMetric(key, start, end)}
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
