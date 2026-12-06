import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Txt } from '../ui';
import { Brand, CARD_W, INK, LIME, MONO, ShareCardSheet, T, styles } from './ShareRouteSheet';

/**
 * Share or save the day's steps: steps against the goal, calories burned, distance and
 * active minutes, in a few card styles (plain or on the person's own photo).
 *
 * day: { steps, goal, kcal, km, activeMin, iso }
 */

/** Progress ring with the steps in the middle. */
function Ring({ m, c, glass, size = 220, top = 40 }) {
  const R = size / 2 - 12;
  const circ = 2 * Math.PI * R;
  return (
    <View style={{ position: 'absolute', top, left: (CARD_W - size) / 2, width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={R} stroke={c.track} strokeWidth={14} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={R}
          stroke={c.accent}
          strokeWidth={14}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ * Math.max(m.ratio, 0.02)} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 44, fontWeight: '800', letterSpacing: -1.5, maxWidth: size - 50 }}>
          {m.steps}
        </T>
        <T glass={glass} style={{ color: c.sub, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 }}>
          OF {m.goal} STEPS
        </T>
      </View>
    </View>
  );
}

/** Three numbers side by side. */
function Stats3({ m, c, glass, style }) {
  return (
    <View style={[styles.row3, style]}>
      {[
        [m.kcal, 'kcal burned'],
        [m.km, 'km'],
        [m.activeMin, 'active min'],
      ].map(([v, l]) => (
        <View key={l} style={{ flex: 1, alignItems: 'center' }}>
          <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={[styles.value22, { color: c.text }]}>
            {v}
          </T>
          <T glass={glass} style={[styles.label, { color: c.sub, fontSize: 10 }]}>{l}</T>
        </View>
      ))}
    </View>
  );
}

const DAY_STYLES = [
  {
    id: 'ring',
    name: 'Ring',
    render: ({ m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg }]}>
        <T glass={glass} style={[styles.kicker, { position: 'absolute', top: 22, left: 0, right: 0, textAlign: 'center', color: c.accent }]}>
          {m.date}
        </T>
        <Ring m={m} c={c} glass={glass} top={52} />
        <T glass={glass} style={{ position: 'absolute', top: 284, left: 0, right: 0, textAlign: 'center', color: c.text, fontSize: 15, fontWeight: '700' }}>
          {m.headline}
        </T>
        <Stats3 m={m} c={c} glass={glass} style={{ left: 18, right: 18, top: 320 }} />
        <Brand c={c} glass={glass} style={{ left: 0, right: 0, bottom: 18, textAlign: 'center' }} />
      </View>
    ),
  },
  {
    id: 'big',
    name: 'Big steps',
    render: ({ m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 26 }]}>
        <T glass={glass} style={[styles.kicker, { color: c.accent }]}>Daily steps · {m.date}</T>
        <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 84, fontWeight: '800', letterSpacing: -4, lineHeight: 92, marginTop: 14 }}>
          {m.steps}
        </T>
        <T glass={glass} style={{ color: c.text, fontSize: 22, fontWeight: '800', letterSpacing: 4, marginTop: -2 }}>STEPS</T>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: c.track, marginTop: 22, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(m.ratio * 100)}%`, height: 10, borderRadius: 5, backgroundColor: c.accent }} />
        </View>
        <T glass={glass} style={{ color: c.sub, fontSize: 13, fontWeight: '600', marginTop: 8 }}>
          {m.pct}% of {m.goal} goal
        </T>
        <Stats3 m={m} c={c} glass={glass} style={{ left: 20, right: 20, bottom: 56 }} />
        <Brand c={c} glass={glass} style={{ left: 26, bottom: 22 }} />
      </View>
    ),
  },
  {
    id: 'poster',
    name: 'Poster',
    palette: (glass) =>
      glass
        ? { bg: 'transparent', text: '#FFFFFF', sub: 'rgba(255,255,255,0.85)', accent: LIME, track: 'rgba(255,255,255,0.35)', chip: 'rgba(0,0,0,0.45)', chipText: '#FFFFFF' }
        : { bg: LIME, text: INK, sub: 'rgba(17,17,17,0.6)', accent: INK, track: 'rgba(17,17,17,0.15)', chip: INK, chipText: LIME },
    render: ({ m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 24 }]}>
        <T glass={glass} style={{ color: glass ? LIME : INK, fontSize: 56, fontWeight: '900', letterSpacing: -2, lineHeight: 58 }}>
          {m.reached ? 'GOAL\nCRUSHED' : 'DAILY\nSTEPS'}
        </T>
        <T glass={glass} style={[styles.kicker, { color: c.sub, marginTop: 6 }]}>{m.date}</T>
        <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 72, fontWeight: '900', letterSpacing: -3, marginTop: 30 }}>
          {m.steps}
        </T>
        <T glass={glass} style={{ color: c.sub, fontSize: 14, fontWeight: '700' }}>steps · goal {m.goal}</T>
        <View style={[styles.chips, { bottom: 24, left: 24, right: 24 }]}>
          {[`${m.kcal} KCAL`, `${m.km} KM`, `${m.activeMin} MIN`].map((x) => (
            <View key={x} style={[styles.chip, { backgroundColor: c.chip }]}>
              <Txt style={{ color: c.chipText, fontSize: 13, fontWeight: '800', letterSpacing: 0.5 }}>{x}</Txt>
            </View>
          ))}
        </View>
      </View>
    ),
  },
  {
    id: 'stack',
    name: 'Stacked',
    render: ({ m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 26 }]}>
        <T glass={glass} style={[styles.kicker, { color: c.accent, marginBottom: 14 }]}>{m.date}</T>
        <View style={{ gap: 12 }}>
          {[
            ['STEPS', m.steps, ''],
            ['GOAL', `${m.pct}`, `% of ${m.goal}`],
            ['CALORIES BURNED', m.kcal, 'kcal'],
            ['DISTANCE', m.km, 'km'],
            ['ACTIVE', m.activeMin, 'min'],
          ].map(([l, v, u]) => (
            <View key={l}>
              <T glass={glass} style={[styles.label, { color: c.sub }]}>{l}</T>
              <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 30, fontWeight: '800', letterSpacing: -1 }}>
                {v}
                {u ? <T glass={glass} style={{ color: c.sub, fontSize: 15, fontWeight: '700' }}> {u}</T> : null}
              </T>
            </View>
          ))}
        </View>
        <Brand c={c} glass={glass} style={{ right: 26, bottom: 22 }} />
      </View>
    ),
  },
  {
    id: 'minimal',
    name: 'Minimal',
    render: ({ m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }]}>
        <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 70, fontWeight: '800', letterSpacing: -3 }}>
          {m.steps}
        </T>
        <T glass={glass} style={{ color: c.sub, fontSize: 13, fontWeight: '700', letterSpacing: 3, marginTop: 2 }}>STEPS TODAY</T>
        <T glass={glass} style={{ color: c.text, fontSize: 16, fontWeight: '700', marginTop: 30, textAlign: 'center' }}>
          {m.kcal} kcal · {m.km} km · {m.activeMin} min
        </T>
        <T glass={glass} style={{ position: 'absolute', left: 0, right: 0, bottom: 28, textAlign: 'center', color: c.sub, fontSize: 11, fontWeight: '700', letterSpacing: 3 }}>
          FITSERA · {m.date.toUpperCase()}
        </T>
      </View>
    ),
  },
  {
    id: 'receipt',
    name: 'Receipt',
    palette: (glass) =>
      glass
        ? { bg: 'transparent', text: '#FFFFFF', sub: 'rgba(255,255,255,0.85)', accent: '#FFFFFF', track: 'rgba(255,255,255,0.4)' }
        : { bg: '#FBFAF6', text: INK, sub: '#6B6B66', accent: INK, track: '#C9C9C2' },
    render: ({ m, c, glass }) => {
      const rows = [
        ['STEPS', m.steps],
        ['GOAL', m.goal],
        ['PROGRESS', `${m.pct}%`],
        ['CALORIES', `${m.kcal} KCAL`],
        ['DISTANCE', `${m.km} KM`],
        ['ACTIVE', `${m.activeMin} MIN`],
      ];
      const dash = <View style={{ height: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: c.track, marginVertical: 10 }} />;
      return (
        <View style={[styles.fill, { backgroundColor: c.bg, paddingHorizontal: 26, paddingTop: 30 }]}>
          <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 18, fontWeight: '700', textAlign: 'center', letterSpacing: 2 }}>FITSERA</T>
          <T glass={glass} style={{ fontFamily: MONO, color: c.sub, fontSize: 11, textAlign: 'center', marginTop: 4 }}>DAILY STEPS · {m.date.toUpperCase()}</T>
          {dash}
          {rows.map(([l, v]) => (
            <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 }}>
              <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 14 }}>{l}</T>
              <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 14, fontWeight: '700' }}>{v}</T>
            </View>
          ))}
          {dash}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 16, fontWeight: '700' }}>TOTAL</T>
            <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 16, fontWeight: '700' }}>{m.steps}</T>
          </View>
          <T glass={glass} style={{ fontFamily: MONO, color: c.sub, fontSize: 11, textAlign: 'center', marginTop: 18 }}>
            {m.reached ? 'GOAL REACHED. KEEP MOVING' : 'THANK YOU FOR MOVING'}
          </T>
        </View>
      );
    },
  },
];

const fmtIN = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');

export default function ShareDaySheet({ visible, onClose, day }) {
  if (!day) return null;
  const steps = Math.max(0, Number(day.steps) || 0);
  const goal = Math.max(1, Number(day.goal) || 10000);
  const ratio = Math.min(1, steps / goal);
  const reached = steps >= goal;
  const date = day.iso
    ? new Date(`${day.iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  const m = {
    steps: fmtIN(steps),
    goal: fmtIN(goal),
    pct: Math.round((steps / goal) * 100),
    ratio,
    reached,
    kcal: fmtIN(day.kcal),
    km: (Number(day.km) || 0).toFixed(1),
    activeMin: String(Math.round(Number(day.activeMin) || 0)),
    date,
    headline: reached ? 'Daily goal reached' : `${fmtIN(goal - steps)} steps to go`,
  };
  return (
    <ShareCardSheet
      visible={visible}
      onClose={onClose}
      templates={DAY_STYLES}
      a={day}
      m={m}
      title="Share your day"
      dialogTitle="Share your steps"
    />
  );
}
