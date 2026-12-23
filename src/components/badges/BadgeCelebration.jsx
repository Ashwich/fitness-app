import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Dimensions, Easing, Modal, StyleSheet, View } from 'react-native';
import { Button, Txt } from '../ui';
import { colors } from '../../theme/opengym';
import { useAuth } from '../../context/AuthContext';
import BadgeMedal from './BadgeMedal';
import { whenPromptsIdle } from '../../services/promptQueue';
import { checkBadges, emitBadgesChange, markCelebrated, onBadgeCheckRequest } from '../../services/badges';

const { width: W, height: H } = Dimensions.get('window');

// Other popups wait while a badge is being celebrated (two popups at once: iPhone shows
// only the first).
let showing = false;
export const isCelebrating = () => showing;
const CONFETTI = ['#D4F25A', '#16A34A', '#2563EB', '#F59E0B', '#EC4899', '#FFFFFF', '#7C3AED'];

/** One falling, spinning piece of confetti. */
function Piece({ i, play }) {
  const t = useRef(new Animated.Value(0)).current;
  const spec = useMemo(
    () => ({
      x: Math.random() * W,
      drift: (Math.random() - 0.5) * 140,
      delay: Math.random() * 500,
      dur: 2200 + Math.random() * 1600,
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 8,
      spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
      color: CONFETTI[i % CONFETTI.length],
      round: Math.random() > 0.7,
    }),
    [i],
  );
  useEffect(() => {
    if (!play) return;
    t.setValue(0);
    Animated.timing(t, {
      toValue: 1,
      duration: spec.dur,
      delay: spec.delay,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [play, spec, t]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: spec.x,
        top: -30,
        width: spec.w,
        height: spec.round ? spec.w : spec.h,
        borderRadius: spec.round ? spec.w : 2,
        backgroundColor: spec.color,
        opacity: t.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, H * 0.95] }) },
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, spec.drift] }) },
          { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${spec.spin}deg`] }) },
        ],
      }}
    />
  );
}

/**
 * Checks for new badges when asked (and when the app comes back), and plays the
 * "badge unlocked" moment: the medal springs in with a wobble and a pulsing glow while
 * confetti falls. Several new badges at once show the best one and how many more.
 */
export default function BadgeCelebration({ onOpenBadges }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [queue, setQueue] = useState([]);
  const [play, setPlay] = useState(0);
  const pop = useRef(new Animated.Value(0)).current;
  const wobble = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const text = useRef(new Animated.Value(0)).current;

  const check = useCallback(
    async (opts) => {
      if (!userId) return;
      const fresh = await checkBadges(userId, opts).catch(() => []);
      // Progress (best day, streak) can move without a new badge: refresh the lists either way.
      emitBadgesChange();
      // Badges stay "to celebrate" until this is closed, so one that couldn't be shown last
      // time (another popup was open) comes back here.
      if (!fresh.length) return;
      // Never on top of a permission sheet (iPad: two at once can freeze the screen).
      await whenPromptsIdle();
      setQueue((q) => (q.length ? q : fresh));
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return undefined;
    const t = setTimeout(() => check(), 2500);
    // Steps keep climbing while the app is open; look again every few minutes.
    const every = setInterval(() => AppState.currentState === 'active' && check(), 4 * 60000);
    const off = onBadgeCheckRequest((opts) => check(opts));
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearTimeout(t);
      clearInterval(every);
      off();
      sub.remove();
    };
  }, [userId, check]);

  const badge = queue[0];
  showing = Boolean(badge);
  useEffect(() => {
    if (!badge) return undefined;
    setPlay((n) => n + 1);
    pop.setValue(0);
    wobble.setValue(0);
    text.setValue(0);
    Animated.sequence([
      Animated.delay(150),
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 70, useNativeDriver: true }),
    ]).start();
    Animated.sequence([
      Animated.delay(350),
      Animated.timing(wobble, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }),
    ]).start();
    Animated.timing(text, { toValue: 1, duration: 450, delay: 550, useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [badge, pop, wobble, glow, text]);

  if (!badge) return null;
  const more = queue.length - 1;
  const close = () => {
    markCelebrated(userId, queue.map((b) => b.id)).catch(() => {});
    setQueue([]);
  };
  const times = badge.repeat && badge.count > 1 ? `Earned ${badge.count} times` : null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.backdrop}>
        {Array.from({ length: 36 }).map((_, i) => (
          <Piece key={i} i={i} play={play} />
        ))}
        <View style={styles.center}>
          <Txt style={styles.kicker}>Badge unlocked</Txt>
          <View style={styles.medalWrap}>
            <Animated.View
              style={[
                styles.glow,
                {
                  backgroundColor: badge.colors[0],
                  opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
                  transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.7] }) }],
                },
              ]}
            />
            <Animated.View
              style={{
                transform: [
                  { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) },
                  {
                    rotate: wobble.interpolate({
                      inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
                      outputRange: ['0deg', '-14deg', '10deg', '-6deg', '3deg', '0deg'],
                    }),
                  },
                ],
                opacity: pop.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
              }}
            >
              <BadgeMedal badge={badge} size={180} />
            </Animated.View>
          </View>
          <Animated.View
            style={{
              alignItems: 'center',
              gap: 8,
              opacity: text,
              transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
            }}
          >
            <Txt style={styles.title}>{badge.title}</Txt>
            {times ? <Txt style={styles.more}>{times}</Txt> : null}
            <Txt style={styles.text}>{badge.text}</Txt>
            {more > 0 ? (
              <Txt style={styles.more}>
                + {more} more {more === 1 ? 'badge' : 'badges'} unlocked
              </Txt>
            ) : null}
          </Animated.View>
          <View style={styles.actions}>
            <Button title="Awesome!" variant="lime" onPress={close} />
            {onOpenBadges ? (
              <Button
                title="See my badges"
                variant="secondary"
                onPress={() => {
                  close();
                  onOpenBadges();
                }}
              />
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,10,10,0.88)', alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', paddingHorizontal: 32, gap: 18, width: '100%' },
  kicker: { color: colors.lime, fontSize: 14, fontWeight: '800', letterSpacing: 2, textTransform: 'uppercase' },
  medalWrap: { width: 240, height: 240, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 180, height: 180, borderRadius: 90 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  text: { color: 'rgba(255,255,255,0.75)', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  more: { color: colors.lime, fontSize: 14, fontWeight: '700' },
  actions: { width: '100%', gap: 6, marginTop: 6 },
});
