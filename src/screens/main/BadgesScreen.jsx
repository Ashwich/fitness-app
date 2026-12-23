import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, Screen, TopBar, Txt } from '../../components/ui';
import { colors } from '../../theme/opengym';
import { useAuth } from '../../context/AuthContext';
import BadgeMedal from '../../components/badges/BadgeMedal';
import { getBadges, onBadgesChange, requestBadgeCheck } from '../../services/badges';

const fmt = (n) => Math.round(n).toLocaleString('en-IN');
const dateLabel = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Badge state for the signed-in account, refreshed on focus and when new ones are earned. */
export function useBadges() {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const load = useCallback(() => {
    getBadges(user?.id).then(setState);
  }, [user?.id]);
  useEffect(() => onBadgesChange(load), [load]);
  useFocusEffect(
    useCallback(() => {
      load();
      requestBadgeCheck();
    }, [load]),
  );
  return state;
}

const km1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('en-IN');

function progressText(b) {
  if (b.earnedAt) {
    const times = b.repeat && b.count > 1 ? ` · ${b.count} times` : '';
    return `Earned ${dateLabel(b.earnedAt)}${times}`;
  }
  if (b.group === 'steps') return `${fmt(b.value)} / ${fmt(b.goal)} steps`;
  if (b.group === 'streak') return `Best streak ${b.value} / ${b.goal} days`;
  if (b.group === 'goal') return 'Not hit yet';
  if (b.id === 'custom-1') return 'Set a distance goal on a walk or run';
  return `Longest ${km1(b.value)} / ${km1(b.goal)} km`;
}

/** Tap a badge: big medal, what it's for, and when it was earned or how close you are. */
function BadgeSheet({ badge, onClose }) {
  if (!badge) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <BadgeMedal badge={badge} earned={Boolean(badge.earnedAt)} progress={badge.progress} size={150} />
          <Txt style={styles.sheetTitle}>{badge.title}</Txt>
          <Txt style={styles.sheetText}>{badge.text}</Txt>
          <View style={[styles.status, badge.earnedAt && { backgroundColor: colors.lime }]}>
            <Txt style={styles.statusText}>{progressText(badge)}</Txt>
          </View>
          <Button title="Close" variant="secondary" style={{ alignSelf: 'stretch' }} onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Grid({ list, onOpen, size = 92 }) {
  return (
    <View style={styles.grid}>
      {list.map((b) => (
        <Pressable
          key={b.id}
          style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}
          onPress={() => onOpen(b)}
          accessibilityRole="button"
          accessibilityLabel={`${b.title}. ${progressText(b)}`}
        >
          <BadgeMedal badge={b} earned={Boolean(b.earnedAt)} progress={b.progress} size={size} />
          <Txt style={[styles.cellTitle, !b.earnedAt && { color: colors.label2 }]} numberOfLines={1}>
            {b.title}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

/** All badges: steps in a day, step goal days and streaks, races and rides. */
export default function BadgesScreen({ navigation }) {
  const state = useBadges();
  const [open, setOpen] = useState(null);
  const list = state?.list || [];
  const steps = list.filter((b) => b.group === 'steps');
  const streak = list.filter((b) => b.group === 'streak' || b.group === 'goal');
  const race = list.filter((b) => b.group === 'race');
  const ride = list.filter((b) => b.group === 'ride');
  const earned = list.filter((b) => b.earnedAt).length;

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="Badges" />}>
      <Card tone="ink" style={styles.summary}>
        <Txt style={styles.summaryBig}>
          {earned}
          <Txt style={styles.summarySmall}> / {list.length || 25} earned</Txt>
        </Txt>
        <Txt style={styles.summaryText}>
          Best day {fmt(state?.bestDay || 0)} steps · current streak {state?.current || 0}{' '}
          {state?.current === 1 ? 'day' : 'days'}
        </Txt>
        {state?.since ? (
          <Txt style={styles.summaryText}>Counting your steps since {dateLabel(`${state.since}T12:00:00`)}</Txt>
        ) : null}
      </Card>

      <View style={{ gap: 6 }}>
        <Txt style={styles.section}>Steps</Txt>
        <Txt style={styles.sectionSub}>Steps in a single day: your day's total, or the walks and runs you record that day.</Txt>
      </View>
      <Grid list={steps} onOpen={setOpen} />

      <View style={{ gap: 6 }}>
        <Txt style={styles.section}>Step goal</Txt>
        <Txt style={styles.sectionSub}>
          Days you hit your daily step goal{state?.goal ? ` (${fmt(state.goal)} steps)` : ''}, and days in a row.
        </Txt>
      </View>
      <Grid list={streak} onOpen={setOpen} />

      <View style={{ gap: 6 }}>
        <Txt style={styles.section}>Races</Txt>
        <Txt style={styles.sectionSub}>One walk or run of the distance. Each one can be earned again and again.</Txt>
      </View>
      <Grid list={race} onOpen={setOpen} />

      <View style={{ gap: 6 }}>
        <Txt style={styles.section}>Rides</Txt>
        <Txt style={styles.sectionSub}>One bike ride of the distance, earned again every time.</Txt>
      </View>
      <Grid list={ride} onOpen={setOpen} />

      <BadgeSheet badge={open} onClose={() => setOpen(null)} />
    </Screen>
  );
}

/** Profile card: latest badges and the next one to earn; opens the full list. */
export function BadgesCard({ onOpen }) {
  const state = useBadges();
  const list = state?.list || [];
  const earned = list.filter((b) => b.earnedAt).sort((a, b) => b.earnedAt - a.earnedAt);
  const next = list.filter((b) => !b.earnedAt).sort((a, b) => b.progress - a.progress)[0];
  const show = [...earned.slice(0, next ? 3 : 4), ...(next ? [next] : [])];
  return (
    <Card onPress={onOpen} style={{ gap: 14 }}>
      <View style={styles.cardHead}>
        <Txt style={styles.cardTitle}>Badges</Txt>
        <Txt style={styles.cardCount}>
          {earned.length} / {list.length || 25}
        </Txt>
      </View>
      <View style={styles.preview}>
        {show.map((b) => (
          <View key={b.id} style={{ alignItems: 'center', gap: 4, flex: 1 }}>
            <BadgeMedal badge={b} earned={Boolean(b.earnedAt)} progress={b.progress} size={64} />
            <Txt style={styles.previewText} numberOfLines={1}>
              {b.earnedAt ? b.title : `Next: ${Math.round(b.progress * 100)}%`}
            </Txt>
          </View>
        ))}
        {Array.from({ length: Math.max(0, 4 - show.length) }).map((_, i) => (
          <View key={`gap-${i}`} style={{ flex: 1 }} />
        ))}
      </View>
      <Txt style={styles.cardFoot}>
        {earned.length ? 'See all badges and what to earn next' : 'Walk, run, ride and hit your step goal to earn badges'}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 6 },
  summaryBig: { color: colors.onInk, fontSize: 34, fontWeight: '800', letterSpacing: -0.8 },
  summarySmall: { color: colors.inkMuted, fontSize: 17, fontWeight: '600' },
  summaryText: { color: colors.inkMuted, fontSize: 13 },
  section: { fontSize: 18, fontWeight: '700', marginHorizontal: 4 },
  sectionSub: { fontSize: 13, color: colors.label2, marginHorizontal: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  cell: { width: '33.33%', alignItems: 'center', gap: 8 },
  cellTitle: { fontSize: 12, fontWeight: '600', textAlign: 'center', paddingHorizontal: 4 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: colors.bg, borderRadius: 28, padding: 24, alignItems: 'center', gap: 12, width: '100%' },
  sheetTitle: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  sheetText: { fontSize: 14, color: colors.label2, textAlign: 'center', lineHeight: 20 },
  status: { backgroundColor: colors.surface2, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, marginBottom: 6 },
  statusText: { fontSize: 13, fontWeight: '700' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  cardCount: { fontSize: 13, color: colors.label2, fontWeight: '600' },
  preview: { flexDirection: 'row', gap: 6 },
  previewText: { fontSize: 11, color: colors.label2, fontWeight: '600' },
  cardFoot: { fontSize: 13, color: colors.label2 },
});
