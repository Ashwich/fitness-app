import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Txt } from '../ui';
import { Icon } from '../ui/Icon';

const LOCKED = ['#EFEFEA', '#D3D3CC', '#8C8C86'];
const ICONS = { streak: 'flame', goal: 'check', race: 'run', ride: 'cycle', steps: 'walk' };

/** Rosette edge: a circle with soft scallops, like a stamped medal. */
function rosette(cx, cy, r, points = 16, depth = 0.07) {
  const n = points * 2;
  let d = '';
  for (let i = 0; i <= n; i += 1) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * (1 - depth) : r;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    d += `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  return `${d}Z`;
}

/**
 * A badge as a medal: scalloped rim, gradient face, big number and a small word.
 * Locked badges are grey; `progress` (0–1) draws how close they are as a ring.
 */
function BadgeMedal({ badge, earned = true, size = 88, progress = 0 }) {
  const [light, dark, ink] = earned ? badge.colors : LOCKED;
  const c = size / 2;
  const id = `g-${badge.id}-${earned ? 1 : 0}`;
  const ringR = c - size * 0.035;
  const circ = 2 * Math.PI * ringR;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={light} />
            <Stop offset="1" stopColor={dark} />
          </LinearGradient>
          <LinearGradient id={`${id}-r`} x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={light} />
            <Stop offset="1" stopColor={dark} />
          </LinearGradient>
        </Defs>
        <Path d={rosette(c, c, c * 0.98)} fill={`url(#${id}-r)`} />
        <Circle cx={c} cy={c} r={c * 0.76} fill={`url(#${id})`} />
        <Circle cx={c} cy={c} r={c * 0.68} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={size * 0.018} />
        {/* Shine across the top-left of the face. */}
        {earned ? (
          <Path
            d={`M${c - c * 0.6} ${c - c * 0.15} A ${c * 0.62} ${c * 0.62} 0 0 1 ${c + c * 0.15} ${c - c * 0.6}`}
            stroke="rgba(255,255,255,0.45)"
            strokeWidth={size * 0.035}
            strokeLinecap="round"
            fill="none"
          />
        ) : null}
        {!earned && progress > 0 ? (
          <Circle
            cx={c}
            cy={c}
            r={ringR}
            fill="none"
            stroke="#111111"
            strokeWidth={size * 0.045}
            strokeDasharray={`${circ * progress} ${circ}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${c} ${c})`}
          />
        ) : null}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.face]} pointerEvents="none">
        <Icon name={ICONS[badge.group] || 'walk'} size={size * 0.17} color={ink} strokeWidth={2.2} />
        <Txt style={{ color: ink, fontSize: size * 0.24, fontWeight: '800', letterSpacing: -0.5, lineHeight: size * 0.27 }}>
          {badge.big}
        </Txt>
        <Txt style={{ color: ink, fontSize: size * 0.085, fontWeight: '800', letterSpacing: 1, opacity: 0.8 }}>
          {badge.small}
        </Txt>
      </View>
      {earned && badge.repeat && badge.count > 1 ? (
        <View style={[styles.count, { minWidth: size * 0.34, height: size * 0.26, borderRadius: size * 0.13 }]}>
          <Txt style={{ color: '#D4F25A', fontSize: Math.max(9, size * 0.12), fontWeight: '800' }}>×{badge.count}</Txt>
        </View>
      ) : null}
      {!earned ? (
        <View style={[styles.lock, { width: size * 0.3, height: size * 0.3, borderRadius: size * 0.15 }]}>
          <Icon name="lock" size={size * 0.16} color="#FFFFFF" strokeWidth={2.2} />
        </View>
      ) : null}
    </View>
  );
}

export default memo(BadgeMedal);

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center' },
  count: {
    position: 'absolute',
    right: -2,
    top: -2,
    paddingHorizontal: 5,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  lock: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
