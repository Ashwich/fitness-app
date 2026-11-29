import { useMemo, useRef, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import WorkoutLiveNative from '../../../modules/workout-live-activity';

// The function-style API (saveToLibraryAsync) now lives under /legacy; the main entry
// throws "deprecated" for it.
let MediaLibrary = null;
try {
  MediaLibrary = require('expo-media-library/legacy');
} catch {
  MediaLibrary = null;
}
import { Button, Segmented, Txt } from '../ui';
import { colors } from '../../theme/opengym';
import { ROUTE_GREEN } from './RouteMap';
import { clock } from '../../services/cardioLiveService';

const CARD_W = 300;
const CARD_H = 450; // 2:3 — sits well on an Instagram story or post
const PATH_BOX = { x: 28, y: 36, w: CARD_W - 56, h: 230 };

/** The route as an SVG path scaled into a box (keeps its real shape). */
export function routePath(route, box = PATH_BOX) {
  const PATH_BOX = box;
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
  const scale = Math.min(PATH_BOX.w / w, PATH_BOX.h / h);
  const ox = PATH_BOX.x + (PATH_BOX.w - w * scale) / 2;
  const oy = PATH_BOX.y + (PATH_BOX.h - h * scale) / 2;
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
  const start = map(xy[0]);
  const end = map(xy[xy.length - 1]);
  return { d, start, end };
}

const pace = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} /km` : '—');

/**
 * Share a finished walk / run: the route's shape (no map), distance, time, calories and steps.
 * "Sticker" is transparent with white lines (drop it on your own story photo); "Card" is a
 * dark card. It goes out through the share sheet, where Instagram (and WhatsApp…) appear.
 */
export default function ShareRouteSheet({ visible, onClose, activity }) {
  const cardRef = useRef(null);
  const [look, setLook] = useState('card');
  const [busy, setBusy] = useState(null);
  const shape = useMemo(() => routePath(activity?.route), [activity]);
  if (!activity) return null;

  const sticker = look === 'sticker';
  const ink = sticker ? '#FFFFFF' : colors.onInk;
  const sub = sticker ? 'rgba(255,255,255,0.85)' : colors.inkMuted;
  const stats = [
    ['Distance', `${(activity.km || 0).toFixed(2)} km`],
    ['Time', clock(activity.elapsedSec || 0)],
    ['Calories', `${activity.kcal || 0} kcal`],
    activity.steps ? ['Steps', activity.steps.toLocaleString('en-IN')] : ['Pace', pace(activity.paceSec)],
  ];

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
      Alert.alert('Saved', 'The image is in your photos.');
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
        <Segmented
          options={[
            { value: 'card', label: 'Card' },
            { value: 'sticker', label: 'Story sticker' },
          ]}
          value={look}
          onChange={setLook}
          stretch
        />
        {/* Checkerboard behind the sticker so its transparency is visible here. */}
        <View style={[styles.preview, sticker && styles.checker]}>
          <View
            ref={cardRef}
            collapsable={false}
            style={[styles.card, { backgroundColor: sticker ? 'transparent' : colors.ink }]}
          >
            <Svg width={CARD_W} height={300}>
              {shape ? (
                <>
                  <Path d={shape.d} stroke={sticker ? '#FFFFFF' : ROUTE_GREEN} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  <Circle cx={shape.start[0]} cy={shape.start[1]} r={6} fill={sticker ? '#FFFFFF' : colors.onInk} />
                  <Circle cx={shape.end[0]} cy={shape.end[1]} r={7} fill={sticker ? '#FFFFFF' : colors.lime} />
                </>
              ) : null}
            </Svg>
            {!shape ? (
              <Txt style={[styles.noRoute, { color: sub }]}>{activity.label || 'Activity'}</Txt>
            ) : null}
            <View style={styles.stats}>
              {stats.map(([label, value]) => (
                <View key={label} style={styles.stat}>
                  <Txt style={[styles.statLabel, { color: sub }]}>{label}</Txt>
                  <Txt style={[styles.statValue, { color: ink }]}>{value}</Txt>
                </View>
              ))}
            </View>
            <Txt style={[styles.date, { color: sub }]}>
              {activity.label || 'Activity'}
              {activity.startedAt
                ? ` · ${new Date(activity.startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                : ''}
            </Txt>
            <Txt style={[styles.brand, { color: sticker ? '#FFFFFF' : colors.lime }]}>FITSERA</Txt>
          </View>
        </View>
        <View style={styles.actions}>
          <Button title="Save image" variant="secondary" style={{ flex: 1 }} loading={busy === 'save'} disabled={Boolean(busy)} onPress={save} />
          <Button title="Share" style={{ flex: 1 }} loading={busy === 'share'} disabled={Boolean(busy)} onPress={share} />
        </View>
        <Txt style={styles.hint}>Share opens WhatsApp, Instagram, Snapchat and every other app on your phone.</Txt>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, gap: 14 },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  preview: { alignSelf: 'center', borderRadius: 22, overflow: 'hidden' },
  checker: { backgroundColor: '#8E8E88' },
  card: { width: CARD_W, height: CARD_H, borderRadius: 22, paddingBottom: 18 },
  noRoute: { position: 'absolute', top: 130, left: 0, right: 0, textAlign: 'center', fontSize: 22, fontWeight: '700' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 24, rowGap: 10 },
  stat: { width: '50%', gap: 2 },
  statLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  statValue: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  actions: { flexDirection: 'row', gap: 10 },
  date: { position: 'absolute', bottom: 16, left: 24, fontSize: 12, fontWeight: '600' },
  brand: { position: 'absolute', bottom: 16, right: 22, fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  hint: { fontSize: 12, color: colors.label3, textAlign: 'center' },
});
