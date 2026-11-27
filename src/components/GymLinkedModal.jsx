import { Modal, StyleSheet, View } from 'react-native';
import { Button, Icon, Txt } from './ui';
import { colors, radii } from '../theme/opengym';
import { useAuth } from '../context/AuthContext';

/**
 * Pops up once when the member's phone number matches a gym that runs on Fitsera:
 * their membership, check-ins and progress now sync, and the Gym tab appears.
 */
export function GymLinkedModal({ onOpenGym }) {
  const { gymWelcome, dismissGymWelcome } = useAuth();
  const name = gymWelcome?.gym?.name || gymWelcome?.gym?.gymName;

  return (
    <Modal visible={Boolean(gymWelcome)} transparent animationType="fade" onRequestClose={dismissGymWelcome}>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.badge}>
            <Icon name="gym" size={30} color={colors.ink} />
          </View>
          <Txt style={styles.title}>{name ? `You're linked to ${name}` : 'Your gym uses Fitsera'}</Txt>
          <Txt style={styles.body}>
            We found your membership with this number. Your check-ins, streaks and trainer plans now sync with your
            gym so you can track your progress together.
          </Txt>
          <Button
            title="Open my gym"
            onPress={() => {
              dismissGymWelcome();
              onOpenGym?.();
            }}
          />
          <Button title="Later" variant="ghost" height={44} onPress={dismissGymWelcome} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: 24,
    gap: 12,
    alignItems: 'stretch',
  },
  badge: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 20, color: colors.label2, textAlign: 'center', marginBottom: 8 },
});
