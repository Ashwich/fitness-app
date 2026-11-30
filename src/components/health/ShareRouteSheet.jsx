import { useMemo, useRef, useState } from 'react';
import { Alert, Dimensions, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import WorkoutLiveNative from '../../../modules/workout-live-activity';
import { Button, Icon, Switch, Txt } from '../ui';
import { colors } from '../../theme/opengym';
import { ROUTE_GREEN } from './RouteMap';
import { clock } from '../../services/cardioLiveService';

// The function-style API (saveToLibraryAsync) now lives under /legacy; the main entry
// throws "deprecated" for it.
let MediaLibrary = null;
try {
  MediaLibrary = require('expo-media-library/legacy');
} catch {
  MediaLibrary = null;
}

const CARD_W = 300;
const CARD_H = 450; // 2:3 — sits well on an Instagram story or post
const PATH_BOX = { x: 28, y: 36, w: CARD_W - 56, h: 230 };
const LIME = '#D4F25A';
const INK = '#111111';
const MONO = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

/** The route as an SVG path scaled into a box (keeps its real shape). */
export function routePath(route, box = PATH_BOX) {
  const pts = (route || []).flat();
  if (pts.length < 2) return null;
  const lat0 = (pts[0][0] * Math.PI) / 180;
  const xy = pts.map((p) => [p[1] * Math.cos(lat0), -p[0]]);
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX || 1e-9;
  const h = Math.max(...ys) - minY || 1e-9;
  const scale = Math.min(box.w / w, box.h / h);
  const ox = box.x + (box.w - w * scale) / 2;
  const oy = box.y + (box.h - h * scale) / 2;
  const map = ([x, y]) => [ox + (x - minX) * scale, oy + (y - minY) * scale];
  let i = 0;
  const d = (route || [])
    .filter((seg) => seg.length > 1)
    .map((seg) => {
      const part = seg
        .map((_, k) => {
          const [x, y] = map(xy[i + k]);
          return `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
      i += seg.length;
      return part;
    })
    .join(' ');
  return { d, start: map(xy[0]), end: map(xy[xy.length - 1]) };
}

const paceOf = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : null);

/* --------------------------------------------------------------------- pieces */

/** The route drawn into a box of the card (or the activity icon when there's no route). */
function Route({ route, box, color, width = 6, dots = true, startColor, endColor, kind, iconColor }) {
  const shape = useMemo(() => routePath(route, { x: 0, y: 0, w: box.w, h: box.h }), [route, box.w, box.h]);
  return (
    <View style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h }}>
      {shape ? (
        <Svg width={box.w} height={box.h} style={{ overflow: 'visible' }}>
          <Path d={shape.d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {dots ? (
            <>
              <Circle cx={shape.start[0]} cy={shape.start[1]} r={width} fill={startColor || color} />
              <Circle cx={shape.end[0]} cy={shape.end[1]} r={width + 1} fill={endColor || color} />
            </>
          ) : null}
        </Svg>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={kind === 'run' ? 'run' : 'walk'} size={Math.min(box.w, box.h) * 0.45} color={iconColor || color} strokeWidth={1.5} />
        </View>
      )}
    </View>
  );
}

/** Text with a soft shadow when it sits on a photo (transparent export). */
function T({ s, glass, style, children, ...rest }) {
  return (
    <Txt style={[glass && styles.shadow, style, s]} {...rest}>
      {children}
    </Txt>
  );
}

/* ------------------------------------------------------------------- the styles */

/**
 * Each style gets the numbers (m) and a palette (c), and lays them out in its own way.
 * `glass` = transparent export: no background, white text with a shadow.
 */
const STYLES = [
  {
    id: 'classic',
    name: 'Classic',
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg }]}>
        <Route route={a.route} kind={a.kind} box={{ x: 30, y: 34, w: 240, h: 220 }} color={c.route} startColor={c.text} endColor={c.accent} />
        <View style={[styles.grid2, { top: 282 }]}>
          {[
            ['Distance', `${m.km} km`],
            ['Time', m.time],
            ['Calories', `${m.kcal} kcal`],
            m.steps ? ['Steps', m.steps] : ['Pace', m.pace ? `${m.pace} /km` : '—'],
          ].map(([l, v]) => (
            <View key={l} style={{ width: '50%', marginBottom: 10 }}>
              <T glass={glass} style={[styles.label, { color: c.sub }]}>{l}</T>
              <T glass={glass} style={[styles.value22, { color: c.text }]}>{v}</T>
            </View>
          ))}
        </View>
        <Footer m={m} c={c} glass={glass} />
      </View>
    ),
  },
  {
    id: 'big',
    name: 'Big distance',
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 26 }]}>
        <T glass={glass} style={[styles.kicker, { color: c.accent }]}>{m.label} · {m.date}</T>
        <T glass={glass} numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 92, fontWeight: '800', letterSpacing: -4, lineHeight: 96, marginTop: 8 }}>{m.km}</T>
        <T glass={glass} style={{ color: c.text, fontSize: 22, fontWeight: '800', letterSpacing: 4, marginTop: -4 }}>KILOMETRES</T>
        <Route route={a.route} kind={a.kind} box={{ x: 150, y: 170, w: 124, h: 140 }} color={c.route} width={5} endColor={c.accent} />
        <View style={[styles.row3, { left: 26, right: 26, bottom: 54 }]}>
          {[
            ['Time', m.time],
            ['Calories', m.kcal],
            [m.steps ? 'Steps' : 'Pace', m.steps || m.pace || '—'],
          ].map(([l, v]) => (
            <View key={l} style={{ flex: 1 }}>
              <T glass={glass} style={[styles.value18, { color: c.text }]}>{v}</T>
              <T glass={glass} style={[styles.label, { color: c.sub }]}>{l}</T>
            </View>
          ))}
        </View>
        <Brand c={c} glass={glass} style={{ left: 26, bottom: 22 }} />
      </View>
    ),
  },
  {
    id: 'minimal',
    name: 'Minimal',
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg }]}>
        <Route route={a.route} kind={a.kind} box={{ x: 34, y: 50, w: 232, h: 290 }} color={c.route} width={4} dots={false} />
        <T glass={glass} style={{ position: 'absolute', left: 0, right: 0, bottom: 64, textAlign: 'center', color: c.text, fontSize: 17, fontWeight: '700' }}>
          {m.km} km  ·  {m.time}  ·  {m.kcal} kcal
        </T>
        <T glass={glass} style={{ position: 'absolute', left: 0, right: 0, bottom: 28, textAlign: 'center', color: c.sub, fontSize: 11, fontWeight: '700', letterSpacing: 3 }}>
          FITSERA
        </T>
      </View>
    ),
  },
  {
    id: 'stack',
    name: 'Stacked',
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 26 }]}>
        <Route route={a.route} kind={a.kind} box={{ x: 150, y: 40, w: 126, h: 330 }} color={c.route} width={5} endColor={c.accent} />
        <View style={{ gap: 14, marginTop: 8 }}>
          {[
            ['DISTANCE', `${m.km}`, 'km'],
            ['TIME', m.time, ''],
            ['PACE', m.pace || '—', m.pace ? '/km' : ''],
            ['CALORIES', `${m.kcal}`, 'kcal'],
            ['STEPS', m.steps || '—', ''],
          ].map(([l, v, u]) => (
            <View key={l}>
              <T glass={glass} style={[styles.label, { color: c.sub }]}>{l}</T>
              <T glass={glass} style={{ color: c.text, fontSize: 30, fontWeight: '800', letterSpacing: -1 }}>
                {v}
                {u ? <T glass={glass} style={{ color: c.sub, fontSize: 15, fontWeight: '700' }}> {u}</T> : null}
              </T>
            </View>
          ))}
        </View>
        <Brand c={c} glass={glass} style={{ left: 26, bottom: 22 }} />
      </View>
    ),
  },
  {
    id: 'poster',
    name: 'Poster',
    // Lime poster: black on lime (transparent: lime type on the photo).
    palette: (glass) =>
      glass
        ? { bg: 'transparent', text: '#FFFFFF', sub: 'rgba(255,255,255,0.85)', accent: LIME, route: LIME, chip: 'rgba(0,0,0,0.45)', chipText: '#FFFFFF' }
        : { bg: LIME, text: INK, sub: 'rgba(17,17,17,0.6)', accent: INK, route: INK, chip: INK, chipText: LIME },
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 24 }]}>
        <T glass={glass} style={{ color: glass ? LIME : INK, fontSize: 78, fontWeight: '900', letterSpacing: -3, lineHeight: 80 }}>
          {m.label.toUpperCase()}
        </T>
        <T glass={glass} style={[styles.kicker, { color: c.sub, marginTop: 2 }]}>{m.date}</T>
        <Route route={a.route} kind={a.kind} box={{ x: 40, y: 130, w: 220, h: 190 }} color={c.route} width={7} />
        <View style={[styles.chips, { bottom: 24, left: 24, right: 24 }]}>
          {[`${m.km} KM`, m.time, `${m.kcal} KCAL`, m.steps ? `${m.steps} STEPS` : m.pace ? `${m.pace} /KM` : null]
            .filter(Boolean)
            .map((x) => (
              <View key={x} style={[styles.chip, { backgroundColor: c.chip }]}>
                <Txt style={{ color: c.chipText, fontSize: 13, fontWeight: '800', letterSpacing: 0.5 }}>{x}</Txt>
              </View>
            ))}
        </View>
      </View>
    ),
  },
  {
    id: 'ring',
    name: 'Ring',
    render: ({ a, m, c, glass }) => {
      const R = 108;
      const circ = 2 * Math.PI * R;
      const goal = Math.min(1, (a.steps || 0) / 10000);
      return (
        <View style={[styles.fill, { backgroundColor: c.bg }]}>
          <Svg width={CARD_W} height={280} style={{ position: 'absolute', top: 22 }}>
            <Circle cx={150} cy={140} r={R} stroke={c.track} strokeWidth={12} fill="none" />
            <Circle
              cx={150}
              cy={140}
              r={R}
              stroke={c.accent}
              strokeWidth={12}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${circ * Math.max(goal, 0.02)} ${circ}`}
              transform="rotate(-90 150 140)"
            />
          </Svg>
          <Route route={a.route} kind={a.kind} box={{ x: 90, y: 92, w: 120, h: 120 }} color={c.route} width={4} endColor={c.accent} />
          <T glass={glass} style={{ position: 'absolute', top: 314, left: 0, right: 0, textAlign: 'center', color: c.text, fontSize: 40, fontWeight: '800', letterSpacing: -1.5 }}>
            {m.steps || m.km}
          </T>
          <T glass={glass} style={{ position: 'absolute', top: 362, left: 0, right: 0, textAlign: 'center', color: c.sub, fontSize: 12, fontWeight: '700', letterSpacing: 1.5 }}>
            {m.steps ? `STEPS · ${m.km} KM · ${m.time} · ${m.kcal} KCAL` : `KM · ${m.time} · ${m.kcal} KCAL`}
          </T>
          <Brand c={c} glass={glass} style={{ alignSelf: 'center', left: 0, right: 0, bottom: 20, textAlign: 'center' }} />
        </View>
      );
    },
  },
  {
    id: 'receipt',
    name: 'Receipt',
    palette: (glass) =>
      glass
        ? { bg: 'transparent', text: '#FFFFFF', sub: 'rgba(255,255,255,0.85)', accent: '#FFFFFF', route: '#FFFFFF', track: 'rgba(255,255,255,0.4)' }
        : { bg: '#FBFAF6', text: INK, sub: '#6B6B66', accent: INK, route: INK, track: '#C9C9C2' },
    render: ({ a, m, c, glass }) => {
      const rows = [
        ['ACTIVITY', m.label.toUpperCase()],
        ['DISTANCE', `${m.km} KM`],
        ['TIME', m.time],
        ['PACE', m.pace ? `${m.pace}/KM` : '--'],
        ['STEPS', m.steps || '--'],
        ['CALORIES', `${m.kcal} KCAL`],
      ];
      const dash = <View style={{ height: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: c.track, marginVertical: 8 }} />;
      return (
        <View style={[styles.fill, { backgroundColor: c.bg, paddingHorizontal: 26, paddingTop: 22 }]}>
          <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 16, fontWeight: '700', textAlign: 'center', letterSpacing: 2 }}>FITSERA</T>
          <T glass={glass} style={{ fontFamily: MONO, color: c.sub, fontSize: 10, textAlign: 'center', marginTop: 2 }}>{m.date.toUpperCase()}</T>
          {dash}
          <View style={{ height: 110 }}>
            <Route route={a.route} kind={a.kind} box={{ x: 64, y: 4, w: 120, h: 100 }} color={c.route} width={3} dots={false} />
          </View>
          {dash}
          {rows.map(([l, v]) => (
            <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
              <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 13 }}>{l}</T>
              <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 13, fontWeight: '700' }}>{v}</T>
            </View>
          ))}
          {dash}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 15, fontWeight: '700' }}>TOTAL</T>
            <T glass={glass} style={{ fontFamily: MONO, color: c.text, fontSize: 15, fontWeight: '700' }}>{m.km} KM</T>
          </View>
          <T glass={glass} style={{ fontFamily: MONO, color: c.sub, fontSize: 10, textAlign: 'center', marginTop: 12 }}>THANK YOU FOR MOVING</T>
        </View>
      );
    },
  },
  {
    id: 'split',
    name: 'Split',
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: glass ? 'transparent' : colors.surface }]}>
        <View style={{ height: 250, backgroundColor: glass ? 'transparent' : INK }}>
          <Route route={a.route} kind={a.kind} box={{ x: 40, y: 26, w: 220, h: 196 }} color={glass ? '#FFFFFF' : LIME} width={6} startColor="#FFFFFF" endColor={glass ? LIME : '#FFFFFF'} />
          <T glass={glass} style={[styles.kicker, { position: 'absolute', left: 20, bottom: 12, color: glass ? '#FFFFFF' : LIME }]}>{m.label} · {m.date}</T>
        </View>
        {glass ? <View style={{ height: 2, backgroundColor: 'rgba(255,255,255,0.8)', marginHorizontal: 20 }} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 24, paddingTop: 18 }}>
          {[
            ['Distance', m.km, 'km'],
            ['Time', m.time, ''],
            ['Calories', m.kcal, 'kcal'],
            [m.steps ? 'Steps' : 'Pace', m.steps || m.pace || '—', m.steps ? '' : '/km'],
          ].map(([l, v, u]) => (
            <View key={l} style={{ width: '50%', marginBottom: 12 }}>
              <T glass={glass} style={[styles.label, { color: glass ? 'rgba(255,255,255,0.85)' : colors.label2 }]}>{l}</T>
              <T glass={glass} style={[styles.value22, { color: glass ? '#FFFFFF' : INK }]}>
                {v}
                {u ? <T glass={glass} style={{ fontSize: 13 }}> {u}</T> : null}
              </T>
            </View>
          ))}
        </View>
        <Brand c={{ accent: glass ? '#FFFFFF' : INK }} glass={glass} style={{ right: 22, bottom: 16 }} />
      </View>
    ),
  },
  {
    id: 'chips',
    name: 'Chips',
    render: ({ a, m, c, glass }) => (
      <View style={[styles.fill, { backgroundColor: c.bg, padding: 22 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T glass={glass} style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{m.label}</T>
          <T glass={glass} style={{ color: c.sub, fontSize: 12, fontWeight: '600' }}>{m.date}</T>
        </View>
        <Route route={a.route} kind={a.kind} box={{ x: 36, y: 64, w: 228, h: 220 }} color={c.route} width={6} endColor={c.accent} />
        <View style={[styles.chips, { left: 22, right: 22, bottom: 50 }]}>
          {[
            ['walk', `${m.km} km`],
            ['timer', m.time],
            ['flame', `${m.kcal} kcal`],
            m.steps ? ['pulse', `${m.steps} steps`] : m.pace ? ['pulse', `${m.pace} /km`] : null,
          ]
            .filter(Boolean)
            .map(([icon, x]) => (
              <View key={x} style={[styles.chip, { backgroundColor: c.chip, flexDirection: 'row', gap: 6 }]}>
                <Icon name={icon} size={15} color={c.chipText} strokeWidth={2.2} />
                <Txt style={{ color: c.chipText, fontSize: 14, fontWeight: '700' }}>{x}</Txt>
              </View>
            ))}
        </View>
        <Brand c={c} glass={glass} style={{ left: 22, bottom: 18 }} />
      </View>
    ),
  },
  {
    id: 'tiles',
    name: 'Tiles',
    render: ({ a, m, c, glass }) => {
      const tile = (bg, border) => [styles.tile, { backgroundColor: glass ? 'rgba(0,0,0,0.35)' : bg }, glass && { borderWidth: 1.5, borderColor: border || 'rgba(255,255,255,0.7)' }];
      const ink = (x) => (glass ? '#FFFFFF' : x);
      return (
        <View style={[styles.fill, { backgroundColor: c.bg, padding: 14, gap: 10 }]}>
          <View style={[tile(INK), { height: 200 }]}>
            <Route route={a.route} kind={a.kind} box={{ x: 20, y: 16, w: 232, h: 150 }} color={LIME} width={5} startColor="#FFFFFF" endColor="#FFFFFF" />
            <T glass={glass} style={{ position: 'absolute', left: 16, bottom: 10, color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>{m.label} · {m.date}</T>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, flex: 1 }}>
            <View style={[tile(LIME, LIME), { flex: 1 }]}>
              <T glass={glass} style={[styles.label, { color: ink('rgba(17,17,17,0.6)') }]}>Distance</T>
              <T glass={glass} style={{ color: ink(INK), fontSize: 34, fontWeight: '800', letterSpacing: -1 }}>{m.km}</T>
              <T glass={glass} style={{ color: ink(INK), fontSize: 13, fontWeight: '700' }}>km</T>
            </View>
            <View style={[tile('#FFFFFF'), { flex: 1 }]}>
              <T glass={glass} style={[styles.label, { color: ink(colors.label2) }]}>Time</T>
              <T glass={glass} style={{ color: ink(INK), fontSize: 28, fontWeight: '800', letterSpacing: -1 }}>{m.time}</T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, flex: 1 }}>
            <View style={[tile('#FFFFFF'), { flex: 1 }]}>
              <T glass={glass} style={[styles.label, { color: ink(colors.label2) }]}>Calories</T>
              <T glass={glass} style={{ color: ink(INK), fontSize: 26, fontWeight: '800' }}>{m.kcal}</T>
            </View>
            <View style={[tile(INK), { flex: 1 }]}>
              <T glass={glass} style={[styles.label, { color: glass ? '#FFFFFF' : 'rgba(255,255,255,0.6)' }]}>{m.steps ? 'Steps' : 'Pace'}</T>
              <T glass={glass} style={{ color: '#FFFFFF', fontSize: 26, fontWeight: '800' }}>{m.steps || m.pace || '—'}</T>
            </View>
          </View>
        </View>
      );
    },
  },
];

function Brand({ c, glass, style }) {
  return (
    <T glass={glass} style={[{ position: 'absolute', color: c.accent, fontSize: 13, fontWeight: '800', letterSpacing: 2 }, style]}>
      FITSERA
    </T>
  );
}

function Footer({ m, c, glass }) {
  return (
    <>
      <T glass={glass} style={{ position: 'absolute', bottom: 16, left: 24, fontSize: 12, fontWeight: '600', color: c.sub }}>
        {m.label} · {m.date}
      </T>
      <Brand c={c} glass={glass} style={{ bottom: 16, right: 22 }} />
    </>
  );
}

/** Default palette: dark card, or white-on-photo for the transparent export. */
const palette = (style, glass) =>
  style.palette
    ? style.palette(glass)
    : glass
      ? { bg: 'transparent', text: '#FFFFFF', sub: 'rgba(255,255,255,0.88)', accent: LIME, route: '#FFFFFF', track: 'rgba(255,255,255,0.35)', chip: 'rgba(0,0,0,0.45)', chipText: '#FFFFFF' }
      : { bg: INK, text: '#FFFFFF', sub: colors.inkMuted, accent: LIME, route: ROUTE_GREEN, track: 'rgba(255,255,255,0.12)', chip: '#262626', chipText: '#FFFFFF' };

/** Small preview of a style for the picker (the real card, scaled down). */
function Thumb({ style, a, m, on, glass, onPress }) {
  const s = 0.2;
  return (
    <Pressable onPress={onPress} style={{ alignItems: 'center', gap: 6 }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${style.name} style`}>
      <View style={[styles.thumb, on && styles.thumbOn, glass && styles.checker]}>
        <View style={{ width: CARD_W, height: CARD_H, transform: [{ scale: s }], position: 'absolute', left: (CARD_W * s - CARD_W) / 2, top: (CARD_H * s - CARD_H) / 2 }}>
          <View style={styles.card}>{style.render({ a, m, c: palette(style, glass), glass })}</View>
        </View>
      </View>
      <Txt style={[styles.thumbName, on && { color: colors.label, fontWeight: '700' }]}>{style.name}</Txt>
    </Pressable>
  );
}

/**
 * Share a finished walk / run in one of ten styles. Every style also exports with a
 * transparent background (white type with a shadow) to put on your own photo or story.
 */
export default function ShareRouteSheet({ visible, onClose, activity }) {
  const cardRef = useRef(null);
  const [styleId, setStyleId] = useState('classic');
  const [glass, setGlass] = useState(false);
  const [busy, setBusy] = useState(null);
  if (!activity) return null;

  const a = activity;
  const m = {
    km: (a.km || 0).toFixed(2),
    time: clock(a.elapsedSec || 0),
    kcal: String(a.kcal || 0),
    steps: a.steps ? a.steps.toLocaleString('en-IN') : null,
    pace: paceOf(a.paceSec),
    label: a.label || (a.kind === 'run' ? 'Run' : 'Walk'),
    date: a.startedAt ? new Date(a.startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '',
  };
  const style = STYLES.find((x) => x.id === styleId) || STYLES[0];
  const c = palette(style, glass);

  // Fit the preview on short phones (the saved image is always full size).
  const winH = Dimensions.get('window').height;
  const scale = Math.max(0.6, Math.min(1, (winH - 380) / CARD_H));

  const capture = () => captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1620 });

  const save = async () => {
    // Android: straight into Pictures/Fitsera (no photos permission needed).
    if (Platform.OS === 'android') {
      setBusy('save');
      try {
        if (!WorkoutLiveNative?.saveImageToGallery) throw new Error('UNSUPPORTED');
        const uri = await capture();
        await WorkoutLiveNative.saveImageToGallery(uri.startsWith('file://') ? uri : `file://${uri}`);
        Alert.alert('Saved', 'The image is in your gallery, in Pictures › Fitsera.');
      } catch (e) {
        if (/UNSUPPORTED/.test(String(e?.message))) {
          Alert.alert('Use Share instead', 'Saving needs Android 10 or newer. Tap Share and pick your gallery or Files.');
        } else {
          Alert.alert('Could not save', e?.message || 'Please try again.');
        }
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!MediaLibrary) {
      Alert.alert('Update Fitsera', 'Saving images needs the latest Fitsera app from the store. You can still share it.');
      return;
    }
    setBusy('save');
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
      if (!perm.granted) {
        Alert.alert('Photos not allowed', 'Allow Fitsera to add photos in Settings to save the image.');
        return;
      }
      const uri = await capture();
      await MediaLibrary.saveToLibraryAsync(uri.startsWith('file://') ? uri : `file://${uri}`);
      Alert.alert('Saved', glass ? 'The transparent image is in your photos.' : 'The image is in your photos.');
    } catch (e) {
      Alert.alert('Could not save', e?.message || 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    setBusy('share');
    try {
      const uri = await capture();
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing not available', 'This phone can’t share images from apps.');
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share your activity' });
    } catch (e) {
      Alert.alert('Could not share', e?.message || 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Txt style={styles.title}>Share or save</Txt>
        {/* Checkerboard behind transparent exports so the see-through parts show. */}
        <View style={{ width: CARD_W * scale, height: CARD_H * scale, alignSelf: 'center' }}>
          <View
            style={[
              styles.preview,
              glass && styles.checker,
              { transform: [{ scale }], position: 'absolute', left: (CARD_W * scale - CARD_W) / 2, top: (CARD_H * scale - CARD_H) / 2 },
            ]}
          >
            <View ref={cardRef} collapsable={false} style={[styles.card, { backgroundColor: 'transparent' }]}>
              {style.render({ a, m, c, glass })}
            </View>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
          {STYLES.map((x) => (
            <Thumb key={x.id} style={x} a={a} m={m} glass={glass} on={x.id === styleId} onPress={() => setStyleId(x.id)} />
          ))}
        </ScrollView>
        <View style={styles.glassRow}>
          <View style={{ flex: 1 }}>
            <Txt style={styles.glassTitle}>Transparent background</Txt>
            <Txt style={styles.hint}>Put it on your own photo or story</Txt>
          </View>
          <Switch value={glass} onChange={setGlass} label="Transparent background" />
        </View>
        <View style={styles.actions}>
          <Button title="Save image" icon="download" variant="secondary" style={{ flex: 1 }} loading={busy === 'save'} disabled={Boolean(busy)} onPress={save} />
          <Button title="Share" icon="share" style={{ flex: 1 }} loading={busy === 'share'} disabled={Boolean(busy)} onPress={share} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 34, gap: 12 },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  preview: { width: CARD_W, height: CARD_H, borderRadius: 22, overflow: 'hidden' },
  checker: { backgroundColor: '#8E8E88' },
  card: { width: CARD_W, height: CARD_H, borderRadius: 22, overflow: 'hidden' },
  fill: { width: CARD_W, height: CARD_H },
  shadow: { textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  label: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  value22: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  value18: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  grid2: { position: 'absolute', left: 24, right: 24, flexDirection: 'row', flexWrap: 'wrap' },
  row3: { position: 'absolute', flexDirection: 'row', gap: 8 },
  chips: { position: 'absolute', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  tile: { borderRadius: 18, padding: 14, overflow: 'hidden', justifyContent: 'flex-end' },
  picker: { gap: 10, paddingHorizontal: 2 },
  thumb: { width: CARD_W * 0.2, height: CARD_H * 0.2, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  thumbOn: { borderColor: colors.ink },
  thumbName: { fontSize: 11, color: colors.label2 },
  glassRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  glassTitle: { fontSize: 15, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10 },
  hint: { fontSize: 12, color: colors.label3 },
});
