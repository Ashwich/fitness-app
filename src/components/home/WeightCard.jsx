import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Button, Field, PillButton, Segmented, Txt, useKeyboardPad } from '../ui';
import { colors, radii } from '../../theme/opengym';
import { kgToLb, lbToKg, setUnits } from '../../services/unitsService';
import { deleteWeight, logWeight, weightOn } from '../../api/services/weightService';
import { getReadableError } from '../../utils/apiError';

const W = 120;
const H = 44;

export const show = (kg, units) => (units === 'imperial' ? kgToLb(kg) : Math.round(kg * 10) / 10);
export const unitOf = (units) => (units === 'imperial' ? 'lb' : 'kg');
export const shortDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

function Sparkline({ points }) {
  if (points.length < 2) return null;
  const vals = points.map((p) => p.weightKg);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const xy = points.map((p, i) => [
    4 + (i / (points.length - 1)) * (W - 8),
    4 + (1 - (p.weightKg - lo) / span) * (H - 8),
  ]);
  const last = xy[xy.length - 1];
  return (
    <Svg width={W} height={H} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Polyline
        points={xy.map((p) => p.join(',')).join(' ')}
        fill="none"
        stroke={colors.ink}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Circle cx={last[0]} cy={last[1]} r={3.5} fill={colors.ink} />
    </Svg>
  );
}

/**
 * Weight on the selected day, change since the first reading, and a trend line.
 * `log` is [{ date, weightKg }] oldest first; `onChange(nextLog)` after saving.
 */
export default function WeightCard({ log, iso, isToday, units, onChange, onOpen }) {
  const [open, setOpen] = useState(false);
  const current = weightOn(log, iso);
  const first = log[0];
  const exact = log.find((x) => x.date === iso);
  const diff = current && first && current.date !== first.date ? current.weightKg - first.weightKg : null;
  const recent = log.filter((x) => x.date <= iso).slice(-30);

  let changeText = 'Log your weight to see your progress';
  if (current && diff == null) changeText = `Started at ${show(current.weightKg, units)} ${unitOf(units)}`;
  if (diff != null) {
    const amt = Math.abs(units === 'imperial' ? diff * 2.20462 : diff).toFixed(1);
    changeText =
      Math.abs(diff) < 0.05
        ? `No change since ${shortDate(first.date)}`
        : `${diff < 0 ? 'Lost' : 'Gained'} ${amt} ${unitOf(units)} since ${shortDate(first.date)}`;
  }

  return (
    <Pressable
      onPress={onOpen}
      disabled={!onOpen}
      accessibilityRole="button"
      accessibilityLabel="Weight history"
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.top}>
        <View style={{ flex: 1, gap: 4 }}>
          <Txt style={styles.caption}>Weight</Txt>
          <Txt style={styles.value}>
            {current ? show(current.weightKg, units) : '—'}
            {current ? <Txt style={styles.unit}> {unitOf(units)}</Txt> : null}
          </Txt>
          {current && current.date !== iso ? (
            <Txt style={styles.caption}>Last logged {shortDate(current.date)}</Txt>
          ) : null}
        </View>
        <Sparkline points={recent} />
      </View>
      <View style={styles.bottom}>
        <Txt
          style={[styles.change, diff != null && Math.abs(diff) >= 0.05 && { color: colors.label, fontWeight: '600' }]}
          numberOfLines={2}
        >
          {changeText}
        </Txt>
        <PillButton title={exact ? 'Edit' : isToday ? 'Log weight' : 'Log for this day'} onPress={() => setOpen(true)} />
      </View>

      <WeightSheet
        visible={open}
        iso={iso}
        units={units}
        initialKg={exact?.weightKg ?? current?.weightKg}
        canDelete={Boolean(exact)}
        onClose={() => setOpen(false)}
        onSaved={(next) => {
          setOpen(false);
          onChange?.(next);
        }}
      />
    </Pressable>
  );
}

export function WeightSheet({ visible, iso, units, initialKg, canDelete, onClose, onSaved }) {
  // Android: keep the sheet (and what's typed) above the keyboard.
  const kbPad = useKeyboardPad();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setText(initialKg ? String(show(initialKg, units)) : '');
      setError('');
    }
    // Not on a units switch: the sheet converts what was typed itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialKg]);

  const save = async () => {
    const n = parseFloat(text.replace(',', '.'));
    const kg = units === 'imperial' ? lbToKg(n) : n;
    if (!(kg >= 20 && kg <= 400)) {
      setError(`Enter your weight in ${unitOf(units)}`);
      return;
    }
    setBusy(true);
    try {
      onSaved(await logWeight(iso, kg));
    } catch (e) {
      setError(getReadableError(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert('Remove this weight?', `The reading for ${shortDate(iso)} will be deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            onSaved(await deleteWeight(iso));
          } catch (e) {
            setError(getReadableError(e));
          }
        },
      },
    ]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: kbPad.pad }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={kbPad.onLayout}
      >
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Txt style={styles.sheetTitle}>Weight · {shortDate(iso)}</Txt>
            <Segmented
              size="sm"
              inset
              value={unitOf(units)}
              onChange={(u) => {
                if (u === unitOf(units)) return;
                // Keep what was typed: convert it to the other unit.
                const n = parseFloat(text.replace(',', '.'));
                if (n > 0) setText(String(u === 'lb' ? kgToLb(n) : lbToKg(n)));
                setUnits(u === 'lb' ? 'imperial' : 'metric');
              }}
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lbs' },
              ]}
            />
          </View>
          <Field
            label={`Weight (${unitOf(units)})`}
            value={text}
            onChangeText={(t) => setText(t.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            placeholder={units === 'imperial' ? '160' : '72.5'}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={save}
            error={error}
          />
          <Button title="Save" onPress={save} loading={busy} />
          {canDelete ? <Button title="Remove reading" variant="danger" onPress={remove} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 18, borderRadius: radii.card, backgroundColor: colors.surface },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  caption: { fontSize: 13, color: colors.label2 },
  value: { fontSize: 32, lineHeight: 38, fontWeight: '600', letterSpacing: -0.8 },
  unit: { fontSize: 15, fontWeight: '500', color: colors.label2 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  change: { flex: 1, fontSize: 14, color: colors.label2 },
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    gap: 12,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '600' },
});
