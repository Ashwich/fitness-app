import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Card, Icon, Screen, TopBar, Txt } from '../../components/ui';
import { colors, FONT_FAMILY, radii } from '../../theme/opengym';
import { apiClient } from '../../api/client';
import { addFoodToMeal } from '../../api/services/diaryService';
import { getPremiumStatus } from '../../services/premiumService';

const MEAL_LABEL = { breakfast: 'Breakfast', brunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' };
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;

/**
 * Photo of a meal → each food with its portion and macros (Gemini on the server). The person
 * checks / edits the portions, then adds them to the meal. Premium, with free daily scans.
 * Params: { meal, date }
 */
export default function FoodScanScreen({ navigation, route }) {
  const meal = route?.params?.meal || 'snacks';
  const date = route?.params?.date || null;
  const [photo, setPhoto] = useState(null);
  const [items, setItems] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const take = async (fromLibrary) => {
    const perm = fromLibrary
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert(fromLibrary ? 'Photos not allowed' : 'Camera not allowed', 'Allow it in Settings to scan your food.');
      return;
    }
    const opts = { mediaTypes: ['images'], quality: 0.35, base64: true, allowsEditing: false, exif: false };
    const res = fromLibrary ? await ImagePicker.launchImageLibraryAsync(opts) : await ImagePicker.launchCameraAsync(opts);
    if (res.canceled || !res.assets?.[0]?.base64) return;
    const a = res.assets[0];
    setPhoto(a.uri);
    setItems(null);
    setNote(null);
    setBusy(true);
    try {
      const out = await apiClient.post(
        '/food/scan',
        { imageBase64: a.base64, mimeType: a.mimeType || 'image/jpeg' },
        { timeout: 60000 },
      );
      const data = out?.data?.data || out?.data;
      const list = (data?.items || []).map((it, i) => ({ ...it, key: `${i}`, on: true, base: it.grams || 100 }));
      setItems(list);
      setNote(data?.note || null);
      if (!list.length) Alert.alert('No food found', 'Try a clearer photo from above, with the whole plate in view.');
      getPremiumStatus({ fresh: true }).catch(() => {});
    } catch (e) {
      const code = e?.response?.data?.code;
      if (e?.response?.status === 402 || code === 'PREMIUM_REQUIRED') {
        navigation.replace('Premium', { reason: 'food_scan' });
        return;
      }
      Alert.alert('Could not scan', e?.response?.data?.error || 'Please check your internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  // Changing the grams scales that food's calories and macros.
  const setGrams = (key, text) =>
    setItems((xs) =>
      xs.map((it) => {
        if (it.key !== key) return it;
        const g = parseFloat(text.replace(',', '.'));
        if (!(g > 0)) return { ...it, gramsText: text };
        const f = g / (it.grams || it.base || 100);
        return {
          ...it,
          gramsText: text,
          grams: g,
          calories: r1(it.calories * f),
          protein: r1(it.protein * f),
          carbs: r1(it.carbs * f),
          fat: r1(it.fat * f),
        };
      }),
    );

  const chosen = (items || []).filter((i) => i.on);
  const total = chosen.reduce(
    (t, i) => ({ kcal: t.kcal + i.calories, p: t.p + i.protein, c: t.c + i.carbs, f: t.f + i.fat }),
    { kcal: 0, p: 0, c: 0, f: 0 },
  );

  const add = async () => {
    if (!chosen.length) return;
    setSaving(true);
    try {
      for (const it of chosen) {
        await addFoodToMeal(
          meal,
          {
            foodId: `scan_${Date.now()}_${it.key}`,
            foodName: it.name,
            amount: Math.round(it.grams || 0),
            servingText: it.portion || undefined,
            calories: r1(it.calories),
            protein: r1(it.protein),
            carbs: r1(it.carbs),
            fat: r1(it.fat),
          },
          date,
        );
      }
      navigation.goBack();
    } catch (e) {
      Alert.alert('Could not add', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      header={<TopBar onBack={() => navigation.goBack()} title={`Scan · ${MEAL_LABEL[meal] || 'Meal'}`} />}
      footer={
        chosen.length ? (
          <Button title={`Add ${chosen.length} to ${MEAL_LABEL[meal] || 'meal'} · ${Math.round(total.kcal)} kcal`} loading={saving} onPress={add} />
        ) : null
      }
    >
      {photo ? (
        <Image source={{ uri: photo }} style={styles.photo} />
      ) : (
        <Card style={styles.empty}>
          <View style={styles.camIcon}>
            <Icon name="camera" size={28} />
          </View>
          <Txt style={styles.emptyTitle}>Snap your plate</Txt>
          <Txt style={styles.emptyText}>
            Take the photo from above with the whole plate in view. We’ll list each food with its portion and macros — you
            can fix anything before adding.
          </Txt>
        </Card>
      )}

      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.label} />
          <Txt style={styles.meta}>Looking at your food…</Txt>
        </View>
      ) : null}

      {items?.length ? (
        <>
          <Card style={{ gap: 4, paddingVertical: 8 }}>
            {items.map((it, i) => (
              <View key={it.key} style={[styles.item, i < items.length - 1 && styles.itemSep]}>
                <Pressable
                  onPress={() => setItems((xs) => xs.map((x) => (x.key === it.key ? { ...x, on: !x.on } : x)))}
                  style={[styles.check, it.on && styles.checkOn]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: it.on }}
                  accessibilityLabel={it.name}
                >
                  {it.on ? <Icon name="check" size={14} strokeWidth={2.4} /> : null}
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <TextInput
                    value={it.name}
                    onChangeText={(t) => setItems((xs) => xs.map((x) => (x.key === it.key ? { ...x, name: t } : x)))}
                    style={styles.name}
                  />
                  <Txt style={styles.meta}>
                    {Math.round(it.calories)} kcal · P {Math.round(it.protein)} · C {Math.round(it.carbs)} · F {Math.round(it.fat)}
                    {it.portion ? ` · ${it.portion}` : ''}
                    {it.confidence === 'low' ? ' · not sure' : ''}
                  </Txt>
                </View>
                <View style={styles.grams}>
                  <TextInput
                    value={it.gramsText ?? String(Math.round(it.grams))}
                    onChangeText={(t) => setGrams(it.key, t)}
                    keyboardType="decimal-pad"
                    style={styles.gramsInput}
                    selectTextOnFocus
                  />
                  <Txt style={styles.meta}>g</Txt>
                </View>
              </View>
            ))}
          </Card>
          <Txt style={styles.foot}>
            Estimates from the photo — oil and hidden ingredients can’t always be seen. Adjust the grams if a portion looks off.
            {note ? ` ${note}` : ''}
          </Txt>
        </>
      ) : null}

      <View style={styles.row}>
        <Button title={photo ? 'Retake' : 'Take photo'} icon="camera" style={{ flex: 1 }} onPress={() => take(false)} loading={false} />
        <Button title="From photos" variant="secondary" style={{ flex: 1 }} onPress={() => take(true)} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radii.xl, backgroundColor: colors.surface3 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 32 },
  camIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 14, color: colors.label2, textAlign: 'center', lineHeight: 20 },
  busy: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  itemSep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.sep },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.ring, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  name: { fontSize: 15, fontWeight: '600', color: colors.label, padding: 0, fontFamily: FONT_FAMILY },
  meta: { fontSize: 12, color: colors.label2 },
  grams: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  gramsInput: {
    minWidth: 56,
    textAlign: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    fontSize: 15,
    fontWeight: '600',
    color: colors.label,
    fontFamily: FONT_FAMILY,
  },
  foot: { fontSize: 12, color: colors.label3, lineHeight: 17, marginHorizontal: 4 },
  row: { flexDirection: 'row', gap: 10 },
});
