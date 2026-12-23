import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { Icon, IconTile, ListCard, ListRow, PillButton, Txt } from '../ui';
import { colors, radii } from '../../theme/opengym';
import { clock, onCardioChange } from '../../services/cardioLiveService';

const TRIGGER = 96; // px to swipe before letting go starts the activity

/**
 * "Walk or run" entry: tap to open, the Walk / Run pills, or swipe the card —
 * right starts a run, left starts a walk. Shows the live session while one is going.
 */
export default function CardioRow({ navigation }) {
  const [live, setLive] = useState({ active: false });
  useEffect(() => onCardioChange(setLive), []);
  const dx = useRef(new Animated.Value(0)).current;

  const go = (kind, autostart) => navigation.navigate('Cardio', { kind, autostart });

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Horizontal drags on this card are ours (not the day swipe of the Today screen).
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_e, g) => dx.setValue(Math.max(-160, Math.min(160, g.dx))),
        onPanResponderRelease: (_e, g) => {
          const kind = g.dx >= TRIGGER ? 'run' : g.dx <= -TRIGGER ? 'walk' : null;
          Animated.spring(dx, { toValue: 0, useNativeDriver: true, friction: 7 }).start();
          if (kind) go(kind, true);
        },
        onPanResponderTerminate: () => Animated.spring(dx, { toValue: 0, useNativeDriver: true }).start(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (live.active) {
    return (
      <ListCard>
        <ListRow
          left={<IconTile name={{ run: 'run', cycle: 'cycle' }[live.kind] || 'walk'} bg={colors.lime} />}
          title={`${live.label} ${live.paused ? 'paused' : 'in progress'} · ${clock(live.elapsedSec)}`}
          subtitle={
            live.kind === 'cycle'
              ? `${live.km.toFixed(2)} km · ${live.kcal} kcal`
              : `${live.steps.toLocaleString('en-IN')} steps · ${live.kcal} kcal`
          }
          chevron
          onPress={() => navigation.navigate('Cardio')}
          last
        />
      </ListCard>
    );
  }

  const runHint = dx.interpolate({ inputRange: [0, 30, TRIGGER], outputRange: [0, 0.5, 1], extrapolate: 'clamp' });
  const walkHint = dx.interpolate({ inputRange: [-TRIGGER, -30, 0], outputRange: [1, 0.5, 0], extrapolate: 'clamp' });

  return (
    <View>
      {/* Revealed behind the card while swiping. */}
      <View style={styles.track} pointerEvents="none">
        <Animated.View style={[styles.side, { opacity: runHint }]}>
          <Icon name="run" size={20} color={colors.label} strokeWidth={2} />
          <Txt style={styles.sideText}>Start run</Txt>
        </Animated.View>
        <Animated.View style={[styles.side, styles.sideRight, { opacity: walkHint }]}>
          <Txt style={styles.sideText}>Start walk</Txt>
          <Icon name="walk" size={20} color={colors.label} strokeWidth={2} />
        </Animated.View>
      </View>
      <Animated.View style={{ transform: [{ translateX: dx }] }} {...pan.panHandlers}>
        <ListCard>
          <ListRow
            left={<IconTile name="walk" />}
            title="Walk, run or ride"
            subtitle="Swipe → run · ← walk"
            // The whole row opens the screen; the pills jump straight to walk or run.
            onPress={() => go(undefined, false)}
            right={
              <View style={styles.btns}>
                <PillButton title="Walk" onPress={() => go('walk', false)} />
                <PillButton title="Run" onPress={() => go('run', false)} />
                <PillButton title="Ride" onPress={() => go('cycle', false)} />
              </View>
            }
            last
          />
        </ListCard>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  btns: { flexDirection: 'row', gap: 6 },
  track: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radii.card,
    backgroundColor: colors.lime,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  side: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sideRight: { marginLeft: 'auto' },
  sideText: { fontSize: 15, fontWeight: '700' },
});
