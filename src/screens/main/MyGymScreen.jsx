import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Button,
  Card,
  IconTile,
  ListCard,
  ListRow,
  Loading,
  Pill,
  PillButton,
  Screen,
  Section,
  TopBar,
  Txt,
} from '../../components/ui';
import { colors } from '../../theme/opengym';
import { useAuth } from '../../context/AuthContext';
import { getGymMatches, retryGymLink, selectGym } from '../../api/services/attendanceService';
import { getReadableError } from '../../utils/apiError';

/**
 * The member's gym, and switching to another gym that has their number on its roster.
 * Check-ins from every gym count towards one streak, so switching never resets it.
 */
export default function MyGymScreen({ navigation }) {
  const { user, completeGymChoice } = useAuth();
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState(null); // { id, name }
  const [matches, setMatches] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [link, list] = await Promise.all([retryGymLink().catch(() => null), getGymMatches().catch(() => [])]);
    setCurrent(link?.linked ? link.gym || null : null);
    setMatches(list || []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const isCurrent = (m) => current && String(current.id) === String(m.gymId);

  const switchTo = (m) =>
    Alert.alert(
      `Switch to ${m.gymName || 'this gym'}?`,
      'Check-ins, trainer plans and the member leaderboard will come from this gym. Your streak and history stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch',
          onPress: async () => {
            setBusy(`${m.gymId}:${m.memberId}`);
            setError('');
            try {
              const result = await selectGym({ gymId: m.gymId, memberId: m.memberId });
              if (!result?.linked) throw new Error(result?.error || 'Could not switch gym');
              completeGymChoice(result);
              await load();
            } catch (e) {
              setError(getReadableError(e));
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );

  const refresh = async () => {
    setLoading(true);
    await load();
  };

  const others = matches.filter((m) => !isCurrent(m));
  const currentMatch = matches.find(isCurrent);
  const phone = user?.phone;

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="My gym" />}>
      {loading ? (
        <Loading />
      ) : (
        <>
          <Card style={{ gap: 14 }}>
            <View style={styles.row}>
              <IconTile name="gym" size={48} bg={current ? colors.lime : colors.surface2} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt style={styles.meta}>{current ? 'Current gym' : 'No gym linked'}</Txt>
                <Txt style={styles.title} numberOfLines={1}>
                  {current?.name || currentMatch?.gymName || (current ? 'Your gym' : 'Not linked yet')}
                </Txt>
              </View>
              {current ? <Pill>Synced</Pill> : null}
            </View>
            {current ? (
              <Button title="Open gym" variant="secondary" height={48} onPress={() => navigation.navigate('MainTabs', { screen: 'Gym' })} />
            ) : null}
          </Card>

          {others.length ? (
            <Section title="Switch gym">
              <ListCard>
                {others.map((m, i) => {
                  const key = `${m.gymId}:${m.memberId}`;
                  return (
                    <ListRow
                      key={key}
                      left={<IconTile name="gym" />}
                      title={m.gymName || 'Gym'}
                      subtitle={m.name ? `Member: ${m.name}` : 'Member'}
                      right={busy === key ? <ActivityIndicator color={colors.label} /> : <PillButton title="Switch" onPress={() => switchTo(m)} />}
                      last={i === others.length - 1}
                    />
                  );
                })}
              </ListCard>
            </Section>
          ) : (
            <Card style={{ gap: 8 }}>
              <Txt style={styles.cardTitle}>Moved to a new gym?</Txt>
              <Txt style={styles.meta}>
                Ask them to add {phone ? phone : 'your phone number'} on Fitsera, then refresh.
              </Txt>
            </Card>
          )}

          {error ? <Txt style={styles.error}>{error}</Txt> : null}

          <Button title="Refresh" variant="ghost" onPress={refresh} />
          <Txt style={styles.foot}>Your streak counts check-ins at every gym, so switching never resets it.</Txt>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { fontSize: 18, fontWeight: '600' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13, color: colors.label2 },
  error: { fontSize: 13, color: colors.red, marginHorizontal: 4 },
  foot: { fontSize: 12, color: colors.label3, textAlign: 'center', marginHorizontal: 16 },
});
