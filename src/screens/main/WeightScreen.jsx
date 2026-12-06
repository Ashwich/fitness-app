import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, ListCard, ListRow, Pill, Screen, Section, Segmented, TopBar, Txt } from '../../components/ui';
import HistoryCard from '../../components/charts/HistoryCard';
import { WeightSheet, shortDate, show, unitOf } from '../../components/home/WeightCard';
import { colors } from '../../theme/opengym';
import { setUnits, useUnits } from '../../services/unitsService';
import { getWeightLog } from '../../api/services/weightService';
import { toLocalISODate } from '../../utils/date';
import { fetchProfile } from '../../api/services/profileService';
import { bmiCategory } from '../../utils/autoGoals';

const BMI_MIN = 15;
const BMI_MAX = 40;
const BMI_BANDS = [
  { label: 'Underweight', from: BMI_MIN, to: 18.5, color: colors.blue },
  { label: 'Healthy', from: 18.5, to: 25, color: '#3F9C4F' },
  { label: 'Overweight', from: 25, to: 30, color: colors.orange },
  { label: 'Obese', from: 30, to: BMI_MAX, color: colors.red },
];
const BMI_NOTES = {
  Underweight: 'Below the healthy range for your height.',
  Healthy: 'You are in the healthy range for your height.',
  Overweight: 'Above the healthy range for your height.',
  Obese: 'Well above the healthy range for your height.',
};

/** BMI from the latest weight, where it sits on the scale, and the healthy weight range. */
function BmiCard({ weightKg, heightCm, units }) {
  if (!weightKg || !heightCm) {
    return (
      <Card style={{ gap: 6 }}>
        <Txt style={styles.cardTitle}>BMI</Txt>
        <Txt style={styles.caption}>Add your height in Settings → Body to see your BMI category.</Txt>
      </Card>
    );
  }
  const m = heightCm / 100;
  const bmi = weightKg / (m * m);
  const cat = bmiCategory(bmi);
  const band = BMI_BANDS.find((b) => b.label === cat);
  const pos = (Math.min(BMI_MAX, Math.max(BMI_MIN, bmi)) - BMI_MIN) / (BMI_MAX - BMI_MIN);
  const conv = (kg) => Math.round(units === 'imperial' ? kg * 2.20462 : kg);
  const lo = conv(18.5 * m * m);
  const hi = conv(24.9 * m * m);
  return (
    <Card style={{ gap: 14 }} accessible accessibilityLabel={`BMI ${bmi.toFixed(1)}, ${cat}`}>
      <View style={styles.bmiHead}>
        <View style={{ gap: 2 }}>
          <Txt style={styles.caption}>BMI</Txt>
          <Txt style={styles.bmiValue}>{bmi.toFixed(1)}</Txt>
        </View>
        <View style={[styles.bmiBadge, { backgroundColor: band.color }]}>
          <Txt style={styles.bmiBadgeText}>{cat}</Txt>
        </View>
      </View>
      <View>
        <View style={styles.scale}>
          {BMI_BANDS.map((b) => (
            <View
              key={b.label}
              style={{ flex: b.to - b.from, backgroundColor: b.color, opacity: b.label === cat ? 1 : 0.28 }}
            />
          ))}
        </View>
        <View style={[styles.marker, { left: `${pos * 100}%` }]} />
        <View style={styles.scaleLabels}>
          {[18.5, 25, 30].map((v) => (
            <Txt key={v} style={[styles.scaleLabel, { left: `${((v - BMI_MIN) / (BMI_MAX - BMI_MIN)) * 100}%` }]}>
              {v}
            </Txt>
          ))}
        </View>
      </View>
      <Txt style={styles.caption}>
        {BMI_NOTES[cat]} Healthy weight for you: {lo}–{hi} {units === 'imperial' ? 'lb' : 'kg'}.
      </Txt>
    </Card>
  );
}

/** Body weight: log it, and see what you've gained or lost over a week, month or year. */
export default function WeightScreen({ navigation }) {
  const units = useUnits();
  const u = unitOf(units);
  const [log, setLog] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(null); // 'YYYY-MM-DD' being logged / edited
  const [heightCm, setHeightCm] = useState(null);

  useFocusEffect(
    useCallback(() => {
      getWeightLog()
        .then((l) => {
          setLog(l || []);
          setReloadKey((n) => n + 1);
        })
        .catch(() => {});
      fetchProfile()
        .then((p) => setHeightCm(Number(p?.heightCm) || null))
        .catch(() => {});
    }, []),
  );

  // Converted to the user's units once, so the chart and stats read in kg or lb.
  const toUnit = (kg) => (units === 'imperial' ? kg * 2.20462 : kg);
  const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const load = async (start, end) => {
    const byDate = Object.fromEntries(log.map((x) => [x.date, toUnit(x.weightKg)]));
    const out = [];
    for (const d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
      const date = toLocalISODate(d);
      out.push({ date, value: byDate[date] ?? null });
    }
    return out;
  };

  const latest = log[log.length - 1];
  const first = log[0];
  const diff = latest && first && latest.date !== first.date ? toUnit(latest.weightKg) - toUnit(first.weightKg) : null;
  const today = toLocalISODate();
  const exact = log.find((x) => x.date === editing);
  const recent = [...log].reverse().slice(0, 30);

  return (
    <Screen
      header={
        <TopBar
          onBack={() => navigation.goBack()}
          title="Weight"
          right={
            <Segmented
              size="sm"
              inset
              value={u}
              onChange={(x) => setUnits(x === 'lb' ? 'imperial' : 'metric')}
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lbs' },
              ]}
            />
          }
        />
      }
    >
      <View style={styles.hero}>
        <Txt style={styles.caption}>{latest ? `Latest · ${shortDate(latest.date)}` : 'No weight logged yet'}</Txt>
        <View style={styles.heroRow}>
          <Txt style={styles.display}>{latest ? show(latest.weightKg, units) : '—'}</Txt>
          {latest ? <Txt style={styles.displayUnit}>{u}</Txt> : null}
        </View>
        {diff != null ? (
          <View style={styles.heroMeta}>
            <Pill>
              {Math.abs(diff) < 0.05 ? 'No change' : `${diff < 0 ? '−' : '+'}${fmt1(Math.abs(diff))} ${u}`}
            </Pill>
            <Txt style={styles.caption}>since {shortDate(first.date)}</Txt>
          </View>
        ) : null}
      </View>

      <BmiCard weightKg={latest?.weightKg} heightCm={heightCm} units={units} />

      <Button title={log.some((x) => x.date === today) ? "Edit today's weight" : 'Log weight'} icon="plus" onPress={() => setEditing(today)} />

      <HistoryCard
        load={load}
        reloadKey={reloadKey}
        chart="line"
        ranges={['week', 'month', 'year']}
        initialRange="month"
        headline="latest"
        format={fmt1}
        unit={u}
        stats={[
          ['Change', 'change'],
          ['Lowest', 'min'],
          ['Highest', 'max'],
        ]}
      />

      {recent.length ? (
        <Section title="History">
          <ListCard>
            {recent.map((x, i) => {
              const prev = log[log.length - 1 - i - 1];
              const d = prev ? toUnit(x.weightKg) - toUnit(prev.weightKg) : null;
              return (
                <ListRow
                  key={x.date}
                  title={`${show(x.weightKg, units)} ${u}`}
                  subtitle={shortDate(x.date)}
                  value={d != null && Math.abs(d) >= 0.05 ? `${d < 0 ? '−' : '+'}${fmt1(Math.abs(d))}` : ''}
                  chevron
                  onPress={() => setEditing(x.date)}
                  last={i === recent.length - 1}
                />
              );
            })}
          </ListCard>
        </Section>
      ) : null}

      <WeightSheet
        visible={!!editing}
        iso={editing || today}
        units={units}
        initialKg={exact?.weightKg ?? latest?.weightKg}
        canDelete={Boolean(exact)}
        onClose={() => setEditing(null)}
        onSaved={(next) => {
          setEditing(null);
          setLog(next);
          setReloadKey((n) => n + 1);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 6, paddingHorizontal: 4, paddingTop: 8 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  caption: { fontSize: 14, color: colors.label2 },
  display: { fontSize: 64, fontWeight: '600', letterSpacing: -2.5, lineHeight: 70, includeFontPadding: false },
  displayUnit: { fontSize: 18, color: colors.label2, marginBottom: 10 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  bmiHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bmiValue: { fontSize: 32, lineHeight: 38, fontWeight: '600', letterSpacing: -0.8 },
  bmiBadge: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999 },
  bmiBadgeText: { fontSize: 13, fontWeight: '600', color: colors.onInk },
  scale: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  marker: {
    position: 'absolute',
    top: -4,
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: colors.surface,
    borderWidth: 4,
    borderColor: colors.ink,
  },
  scaleLabels: { height: 18, marginTop: 6 },
  scaleLabel: { position: 'absolute', width: 32, marginLeft: -16, textAlign: 'center', fontSize: 11, color: colors.label3 },
});
