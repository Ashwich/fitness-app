import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, StyleSheet, View } from 'react-native';
import { Button, Icon, Txt } from './ui';
import { colors } from '../theme/opengym';
import { useAuth } from '../context/AuthContext';
import { isCelebrating } from './badges/BadgeCelebration';
import { promptsIdle } from '../services/promptQueue';
import { checkTrainerInbox, markPopped, markRead, applyTrainerDietTargets } from '../services/trainerInbox';
import { getReadableError } from '../utils/apiError';

/** What a plan from the trainer can be used for, and where it opens. */
export function planCopy(item) {
  const who = item.trainerName ? item.trainerName : 'Your trainer';
  if (item.kind === 'diet') {
    const t = item.targets;
    return {
      icon: 'eat',
      kicker: 'New diet plan',
      title: item.title,
      text: `${who} sent you a diet plan${t?.calories ? ` of ${Math.round(t.calories)} kcal a day` : ''}.`,
      use: t?.calories ? 'Use this diet' : 'Open diet plan',
    };
  }
  return {
    icon: 'train',
    kicker: 'New training plan',
    title: item.title,
    text: `${who} sent you a training plan${item.days ? ` with ${item.days} ${item.days === 1 ? 'day' : 'days'}` : ''}.`,
    use: 'Use this plan',
  };
}

/**
 * Use a plan from the trainer. Diet: its calories and macros become the daily targets
 * (Today, Eat, rings), then the plan opens. Training: it's already first on Train; open it.
 */
export async function applyTrainerPlan(item, navigation) {
  if (item.kind === 'diet') {
    try {
      const applied = await applyTrainerDietTargets(item.targets);
      navigation.navigate('DietPlans');
      if (applied) Alert.alert('Diet plan set', 'Your daily calories and macros now follow your trainer’s plan.');
    } catch (e) {
      Alert.alert('Could not set the plan', getReadableError(e));
    }
    return;
  }
  navigation.navigate('MainTabs', { screen: 'Train' });
}

/**
 * The first time the app is opened after the trainer sends a diet or training plan, a popup
 * says so, with a button to use it right away. Shown once per plan; it's also kept in the
 * notifications (bell on Today).
 */
export default function TrainerPlanPopup({ navigation }) {
  const { user } = useAuth();
  const uid = user?.id;
  const [queue, setQueue] = useState([]);
  const [busy, setBusy] = useState(false);
  const retry = useRef(null);

  const check = useCallback(async () => {
    if (!uid) return;
    const fresh = await checkTrainerInbox(uid).catch(() => []);
    if (!fresh.length) return;
    // Wait for a badge celebration to close first.
    const show = () => {
      if (isCelebrating() || !promptsIdle()) {
        retry.current = setTimeout(show, 1500);
        return;
      }
      setQueue((q) => (q.length ? q : fresh));
    };
    show();
  }, [uid]);

  useEffect(() => {
    if (!uid) return undefined;
    const t = setTimeout(check, 3500);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    // While the app stays open (a trainer may send it during a session at the gym).
    const every = setInterval(() => AppState.currentState === 'active' && check(), 5 * 60000);
    return () => {
      clearTimeout(t);
      clearTimeout(retry.current);
      clearInterval(every);
      sub.remove();
    };
  }, [uid, check]);

  const item = queue[0];
  if (!item) return null;
  const c = planCopy(item);

  const next = async (read) => {
    await markPopped(uid, [item.id]);
    if (read) await markRead(uid, [item.id]);
    setQueue((q) => q.slice(1));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => next(false)} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <Icon name={c.icon} size={28} color={colors.onLime} />
          </View>
          <Txt style={styles.kicker}>{c.kicker}</Txt>
          <Txt style={styles.title}>{c.title}</Txt>
          <Txt style={styles.text}>{c.text}</Txt>
          {item.notes ? (
            <Txt style={styles.notes} numberOfLines={4}>
              “{item.notes}”
            </Txt>
          ) : null}
          <View style={styles.actions}>
            <Button
              title={c.use}
              variant="lime"
              loading={busy}
              onPress={async () => {
                setBusy(true);
                await next(true);
                await applyTrainerPlan(item, navigation);
                setBusy(false);
              }}
            />
            <Button title="Later" variant="ghost" height={44} onPress={() => next(false)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', backgroundColor: colors.bg, borderRadius: 28, padding: 24, gap: 10, alignItems: 'center' },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase', color: colors.label2 },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  text: { fontSize: 15, color: colors.label2, textAlign: 'center', lineHeight: 21 },
  notes: { fontSize: 14, color: colors.label, textAlign: 'center', fontStyle: 'italic', lineHeight: 20 },
  actions: { alignSelf: 'stretch', gap: 4, marginTop: 8 },
});
