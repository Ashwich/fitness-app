import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Field, Txt, useKeyboardPad } from '../ui';
import { colors } from '../../theme/opengym';
import { addFoodToMeal, removeFoodFromMeal } from '../../api/services/diaryService';
import { getReadableError } from '../../utils/apiError';

const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** "2 rotis" × 1.5 → "3 rotis"; anything else is dropped (the grams still show). */
function scaleServing(text, ratio) {
  const m = String(text || '').match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (!m) return undefined;
  const n = Math.round(parseFloat(m[1]) * ratio * 2) / 2;
  return n > 0 ? `${n} ${m[2]}` : undefined;
}

/**
 * Change or remove a food that's already logged (logged the wrong amount, or the wrong food).
 * The diary has no "update item" call, so a change removes the item and adds it back with
 * the new amount and scaled nutrition.
 *
 * item: the diary item { id, foodId, foodName, amount, calories, ... }; meal: diary key.
 */
export default function EditFoodSheet({ visible, item, meal, mealLabel, date, onClose, onChanged }) {
  // Android: keep the sheet (and what's typed) above the keyboard.
  const kbPad = useKeyboardPad();
  const byGrams = Number(item?.amount) > 0;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !item) return;
    setText(String(Math.round(byGrams ? Number(item.amount) : Number(item.calories) || 0)));
    setError('');
    setBusy(null);
  }, [visible, item, byGrams]);

  if (!item) return null;

  const id = item.id || item.foodId;
  const n = parseFloat(String(text).replace(',', '.'));
  const base = byGrams ? Number(item.amount) : Number(item.calories) || 0;
  const ratio = base > 0 && n > 0 ? n / base : 1;

  const save = async () => {
    if (!(n > 0)) {
      setError(byGrams ? 'Enter the amount in grams' : 'Enter the calories');
      return;
    }
    if (Math.abs(ratio - 1) < 0.001) {
      onClose();
      return;
    }
    setBusy('save');
    try {
      const next = { ...item };
      delete next.id;
      for (const k of NUTRIENTS) if (item[k] != null) next[k] = r2(Number(item[k]) * ratio);
      if (byGrams) next.amount = Math.round(n);
      if (item.servingText) {
        const s = scaleServing(item.servingText, ratio);
        if (s) next.servingText = s;
        else delete next.servingText;
      }
      await removeFoodFromMeal(meal, id, date);
      await addFoodToMeal(meal, next, date);
      onChanged?.();
    } catch (e) {
      setError(getReadableError(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = () =>
    Alert.alert('Remove this food?', `${item.foodName || 'This food'} will be removed from ${mealLabel || 'this meal'}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusy('remove');
          try {
            await removeFoodFromMeal(meal, id, date);
            onChanged?.();
          } catch (e) {
            setError(getReadableError(e));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  const kcal = Math.round((Number(item.calories) || 0) * ratio);
  const protein = Math.round((Number(item.protein) || 0) * ratio);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: kbPad.pad }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={kbPad.onLayout}
      >
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Txt style={styles.title} numberOfLines={2}>
            {item.foodName || 'Food'}
          </Txt>
          <Txt style={styles.sub}>{mealLabel}</Txt>
          <Field
            label={byGrams ? 'Amount (grams)' : 'Calories (kcal)'}
            value={text}
            onChangeText={(t) => {
              setText(t.replace(/[^0-9.,]/g, ''));
              setError('');
            }}
            keyboardType="decimal-pad"
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={save}
            error={error}
          />
          {byGrams ? (
            <View style={styles.chips}>
              {[0.5, 1, 1.5, 2].map((x) => {
                const g = Math.round(Number(item.amount) * x);
                const on = String(g) === String(text);
                return (
                  <Pressable
                    key={x}
                    onPress={() => setText(String(g))}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                  >
                    <Txt style={[styles.chipText, on && { color: colors.onInk }]}>{`${g} g`}</Txt>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <Txt style={styles.preview}>
            {kcal} kcal · Protein {protein} g
          </Txt>
          <Button title="Save change" onPress={save} loading={busy === 'save'} disabled={Boolean(busy)} />
          <Button title="Remove from meal" variant="danger" icon="trash" onPress={remove} loading={busy === 'remove'} disabled={Boolean(busy)} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: '700' },
  sub: { fontSize: 13, color: colors.label2, marginTop: -8 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontSize: 14, fontWeight: '600' },
  preview: { fontSize: 14, color: colors.label2 },
});
