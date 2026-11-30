import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconTile, ListCard, ListRow, PillButton } from '../ui';
import { colors } from '../../theme/opengym';
import { clock, onCardioChange } from '../../services/cardioLiveService';

/** "Walk or run" entry: Start buttons, or the live session while one is going. */
export default function CardioRow({ navigation }) {
  const [live, setLive] = useState({ active: false });
  useEffect(() => onCardioChange(setLive), []);

  if (live.active) {
    return (
      <ListCard>
        <ListRow
          left={<IconTile name={live.kind === 'run' ? 'run' : 'walk'} bg={colors.lime} />}
          title={`${live.label} ${live.paused ? 'paused' : 'in progress'} · ${clock(live.elapsedSec)}`}
          subtitle={`${live.steps.toLocaleString('en-IN')} steps · ${live.kcal} kcal`}
          chevron
          onPress={() => navigation.navigate('Cardio')}
          last
        />
      </ListCard>
    );
  }

  return (
    <ListCard>
      <ListRow
        left={<IconTile name="walk" />}
        title="Walk or run"
        subtitle="Live time, steps and calories"
        // The whole row opens the screen; the pills jump straight to walk or run.
        onPress={() => navigation.navigate('Cardio')}
        right={
          <View style={styles.btns}>
            <PillButton title="Walk" onPress={() => navigation.navigate('Cardio', { kind: 'walk' })} />
            <PillButton title="Run" onPress={() => navigation.navigate('Cardio', { kind: 'run' })} />
          </View>
        }
        last
      />
    </ListCard>
  );
}

const styles = StyleSheet.create({
  btns: { flexDirection: 'row', gap: 6 },
});
