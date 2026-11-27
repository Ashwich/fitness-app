import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Icon, Screen, TopBar, Txt } from '../../components/ui';
import { colors, radii } from '../../theme/opengym';
import {
  buyPremium,
  getPlans,
  getPremiumStatus,
  manageSubscription,
  premiumSourceLabel,
  restorePremium,
} from '../../services/premiumService';

const PERKS = [
  ['camera', 'Scan your plate', 'Snap a photo and get every food with its calories and macros.'],
  ['pulse', 'Sleep & recovery insights', 'What your watch data means, and what to change.'],
  ['edit', 'Your own programs', 'Build any split with 1,300+ exercises.'],
  ['flame', 'Smarter targets', 'Calories and macros tuned to your exact goal.'],
];

/**
 * Fitsera Premium: what you get, and the App Store / Google Play subscription.
 * Members whose gym plan includes Premium (or who were gifted it) see that it's active.
 * Params: { reason } — e.g. 'food_scan' when opened from a locked feature.
 */
export default function PremiumScreen({ navigation, route }) {
  const [status, setStatus] = useState(null);
  const [plans, setPlans] = useState(null);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [storeError, setStoreError] = useState('');

  useEffect(() => {
    (async () => {
      const s = await getPremiumStatus({ fresh: true });
      setStatus(s);
      if (s.premium) return;
      try {
        const p = await getPlans(s);
        setPlans(p);
        setPicked(p[0]?.id || null);
        if (!p.length) setStoreError('Subscriptions aren’t available in your store yet.');
      } catch (e) {
        setPlans([]);
        setStoreError(e?.message || 'Could not reach the store.');
      }
    })();
  }, []);

  const buy = async () => {
    const plan = plans?.find((p) => p.id === picked);
    if (!plan) return;
    setBusy(true);
    try {
      const s = await buyPremium(plan);
      setStatus(s);
      if (s.premium) Alert.alert('Welcome to Premium', 'Everything is unlocked.');
    } catch (e) {
      if (e?.message !== 'cancelled') Alert.alert('Purchase not completed', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      const s = await restorePremium();
      setStatus(s);
      Alert.alert(s?.premium ? 'Premium restored' : 'Nothing to restore', s?.premium ? '' : 'No active subscription was found for this store account.');
    } catch (e) {
      Alert.alert('Could not restore', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const scan = status?.features?.food_scan;
  const reason =
    route?.params?.reason === 'food_scan' && scan?.freePerDay
      ? `You’ve used today’s ${scan.freePerDay} free scan${scan.freePerDay === 1 ? '' : 's'}.`
      : null;

  return (
    <Screen
      header={<TopBar onBack={() => navigation.goBack()} icon="close" title="Fitsera Premium" />}
      footer={
        status && !status.premium && plans?.length ? (
          <Button title="Continue" loading={busy} onPress={buy} />
        ) : null
      }
    >
      <View style={styles.hero}>
        <Txt style={styles.badge}>PREMIUM</Txt>
        <Txt style={styles.title}>{status?.premium ? 'You have Premium' : 'Get more out of Fitsera'}</Txt>
        {status?.premium ? <Txt style={styles.sub}>{premiumSourceLabel(status)}</Txt> : reason ? <Txt style={styles.sub}>{reason}</Txt> : null}
      </View>

      <Card style={{ gap: 16 }}>
        {PERKS.map(([icon, title, text]) => (
          <View key={title} style={styles.perk}>
            <View style={styles.perkIcon}>
              <Icon name={icon} size={18} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt style={styles.perkTitle}>{title}</Txt>
              <Txt style={styles.perkText}>{text}</Txt>
            </View>
          </View>
        ))}
      </Card>

      {!status ? (
        <ActivityIndicator color={colors.label2} />
      ) : status.premium ? (
        status.sources?.[0]?.type === 'APPLE' || status.sources?.[0]?.type === 'GOOGLE' ? (
          <Button title="Manage subscription" variant="secondary" onPress={manageSubscription} />
        ) : null
      ) : plans === null ? (
        <ActivityIndicator color={colors.label2} />
      ) : (
        <View style={{ gap: 10 }}>
          {plans.map((p) => {
            const on = p.id === picked;
            return (
              <Pressable
                key={p.id}
                onPress={() => setPicked(p.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={[styles.plan, on && styles.planOn]}
              >
                <View style={{ flex: 1 }}>
                  <Txt style={[styles.planTitle, on && { color: colors.onInk }]}>{p.yearly ? 'Yearly' : 'Monthly'}</Txt>
                  {p.yearly ? <Txt style={[styles.planNote, on && { color: colors.inkMuted }]}>Best value</Txt> : null}
                </View>
                <Txt style={[styles.planPrice, on && { color: colors.onInk }]}>{p.price}</Txt>
              </Pressable>
            );
          })}
          {storeError ? <Txt style={styles.foot}>{storeError}</Txt> : null}
          <Txt style={styles.foot}>
            Renews automatically until you cancel in your App Store or Google Play settings. If your gym uses Fitsera,
            ask them — Premium may be included in your membership.
          </Txt>
          <Pressable onPress={restore} disabled={busy} style={{ alignSelf: 'center', padding: 8 }}>
            <Txt style={styles.restore}>Restore purchase</Txt>
          </Pressable>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  badge: { fontSize: 12, fontWeight: '800', letterSpacing: 2, backgroundColor: colors.lime, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  title: { fontSize: 26, fontWeight: '700', textAlign: 'center', letterSpacing: -0.6 },
  sub: { fontSize: 14, color: colors.label2, textAlign: 'center' },
  perk: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  perkIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  perkTitle: { fontSize: 15, fontWeight: '600' },
  perkText: { fontSize: 13, color: colors.label2, lineHeight: 18 },
  plan: { flexDirection: 'row', alignItems: 'center', padding: 18, borderRadius: radii.xl, backgroundColor: colors.surface },
  planOn: { backgroundColor: colors.ink },
  planTitle: { fontSize: 16, fontWeight: '700' },
  planNote: { fontSize: 12, color: colors.label2, marginTop: 2 },
  planPrice: { fontSize: 17, fontWeight: '700' },
  foot: { fontSize: 12, color: colors.label3, textAlign: 'center', lineHeight: 17, marginHorizontal: 8 },
  restore: { fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
});
