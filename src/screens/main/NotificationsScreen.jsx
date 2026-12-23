import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, Icon, Screen, TopBar, Txt } from '../../components/ui';
import { colors } from '../../theme/opengym';
import { useAuth } from '../../context/AuthContext';
import { checkTrainerInbox, markRead, onInboxChange, snapshotInbox } from '../../services/trainerInbox';
import { applyTrainerPlan, planCopy } from '../../components/TrainerPlanPopup';

const when = (ts) => {
  const d = new Date(ts);
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (days < 1) return `Today, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
  if (days < 2) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Bell on Today: unread count from the trainer inbox, kept up to date. */
export function useInboxUnread() {
  const { user } = useAuth();
  const [unread, setUnread] = useState(() => snapshotInbox().unread);
  useEffect(() => onInboxChange((s) => setUnread(s.unread)), []);
  useFocusEffect(
    useCallback(() => {
      if (user?.id) checkTrainerInbox(user.id).catch(() => {});
    }, [user?.id]),
  );
  return unread;
}

/** Diet and training plans the trainer sent, newest first; each can be used from here. */
export default function NotificationsScreen({ navigation }) {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  // What was new when the screen opened stays marked "new" while it's open.
  const [fresh, setFresh] = useState(() => new Set());

  useEffect(() => onInboxChange((s) => setItems(s.items)), []);
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) return;
      checkTrainerInbox(user.id)
        .catch(() => [])
        .finally(() => {
          const now = snapshotInbox().items;
          setFresh(new Set(now.filter((x) => x.unread).map((x) => x.id)));
          setItems(now);
          // Opening the list reads them (the dot on the bell goes away).
          markRead(user.id).catch(() => {});
        });
    }, [user?.id]),
  );

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="Notifications" />}>
      {items === null ? <ActivityIndicator color={colors.label2} /> : null}
      {items && !items.length ? (
        <Card style={styles.empty}>
          <Icon name="bell" size={28} />
          <Txt style={styles.emptyTitle}>Nothing yet</Txt>
          <Txt style={styles.emptyText}>
            When your trainer sends you a diet or training plan, it shows up here and you can start using it straight away.
          </Txt>
        </Card>
      ) : null}
      {(items || []).map((item) => {
        const c = planCopy(item);
        const isNew = item.unread || fresh.has(item.id);
        return (
          <Card key={item.id} style={[styles.item, isNew && styles.itemNew]}>
            <View style={styles.head}>
              <View style={[styles.icon, !item.current && { backgroundColor: colors.surface2 }]}>
                <Icon name={c.icon} size={20} color={item.current ? colors.onLime : colors.label2} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt style={styles.kicker}>
                  {c.kicker}
                  {isNew ? '  ·  NEW' : ''}
                </Txt>
                <Txt style={styles.title}>{c.title}</Txt>
                <Txt style={styles.meta}>{when(item.at)}</Txt>
              </View>
            </View>
            <Txt style={styles.text}>{c.text}</Txt>
            {item.current ? (
              <View style={styles.row}>
                <Button style={{ flex: 1 }} height={44} title={c.use} onPress={() => applyTrainerPlan(item, navigation)} />
                <Pressable
                  onPress={() =>
                    item.kind === 'diet' ? navigation.navigate('DietPlans') : navigation.navigate('MainTabs', { screen: 'Train' })
                  }
                  style={styles.view}
                  accessibilityRole="button"
                >
                  <Txt style={styles.viewText}>View</Txt>
                </Pressable>
              </View>
            ) : (
              <Txt style={styles.meta}>Replaced by a newer plan from your trainer.</Txt>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 14, color: colors.label2, textAlign: 'center', lineHeight: 20 },
  item: { gap: 12 },
  itemNew: { borderWidth: 2, borderColor: colors.lime },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: colors.label2, textTransform: 'uppercase' },
  title: { fontSize: 17, fontWeight: '700' },
  meta: { fontSize: 12, color: colors.label3 },
  text: { fontSize: 14, color: colors.label2, lineHeight: 20 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  view: { height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  viewText: { fontSize: 15, fontWeight: '600' },
});
