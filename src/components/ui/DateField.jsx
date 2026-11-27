import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { colors } from '../../theme/opengym';
import { Button, FieldButton, Txt } from './index';

const fmt = (d) =>
  d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

/** Date of birth field: Android uses the system dialog, iOS a bottom sheet with Done. */
export function DateField({ label, value, onChange, maximumDate = new Date(), minimumDate }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || new Date(2000, 0, 1));

  const show = () => {
    setDraft(value || new Date(2000, 0, 1));
    setOpen(true);
  };

  return (
    <>
      <FieldButton label={label} value={fmt(value)} placeholder="Select date" onPress={show} />
      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode="date"
          maximumDate={maximumDate}
          minimumDate={minimumDate}
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === 'set' && date) onChange(date);
          }}
        />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <Txt style={styles.title}>{label}</Txt>
            <DateTimePicker
              value={draft}
              mode="date"
              display="spinner"
              themeVariant="light"
              textColor={colors.label}
              maximumDate={maximumDate}
              minimumDate={minimumDate}
              onChange={(_e, date) => date && setDraft(date)}
            />
            <Button
              title="Done"
              onPress={() => {
                onChange(draft);
                setOpen(false);
              }}
            />
          </View>
        </Modal>
      ) : null}
    </>
  );
}

export const timeLabel = (h, m) =>
  new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Pick a time of day. Android: system clock dialog. iOS: bottom sheet with Done. */
export function TimeSheet({ visible, title = 'Time', hour, minute, onClose, onSet }) {
  const [draft, setDraft] = useState(new Date(2000, 0, 1, hour, minute));
  const [shownFor, setShownFor] = useState(false);
  if (visible && !shownFor) {
    setShownFor(true);
    setDraft(new Date(2000, 0, 1, hour, minute));
  } else if (!visible && shownFor) setShownFor(false);
  if (!visible) return null;
  if (Platform.OS === 'android') {
    return (
      <DateTimePicker
        value={draft}
        mode="time"
        onChange={(event, d) => {
          onClose();
          if (event.type === 'set' && d) onSet(d.getHours(), d.getMinutes());
        }}
      />
    );
  }
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Txt style={styles.title}>{title}</Txt>
        <DateTimePicker
          value={draft}
          mode="time"
          display="spinner"
          themeVariant="light"
          textColor={colors.label}
          onChange={(_e, d) => d && setDraft(d)}
        />
        <Button
          title="Done"
          onPress={() => {
            onSet(draft.getHours(), draft.getMinutes());
            onClose();
          }}
        />
      </View>
    </Modal>
  );
}

/** Pick a calendar day. Android: system dialog. iOS: bottom sheet with Done. */
export function DateSheet({ visible, title = 'Choose a day', value, minimumDate, maximumDate, onClose, onSet }) {
  const [draft, setDraft] = useState(value || new Date());
  const [shown, setShown] = useState(false);
  if (visible && !shown) {
    setShown(true);
    setDraft(value || new Date());
  } else if (!visible && shown) setShown(false);
  if (!visible) return null;
  if (Platform.OS === 'android') {
    return (
      <DateTimePicker
        value={draft}
        mode="date"
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        onChange={(event, d) => {
          onClose();
          if (event.type === 'set' && d) onSet(d);
        }}
      />
    );
  }
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Txt style={styles.title}>{title}</Txt>
        <DateTimePicker
          value={draft}
          mode="date"
          display="inline"
          themeVariant="light"
          accentColor={colors.ink}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(_e, d) => d && setDraft(d)}
        />
        <Button
          title="Done"
          onPress={() => {
            onSet(draft);
            onClose();
          }}
        />
      </View>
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
  title: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
});

export default DateField;
