import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Txt } from '../ui';
import { DateSheet } from '../ui/DateField';
import { colors, radii } from '../../theme/opengym';
import { dayTitle, useSelectedDay } from '../../context/SelectedDayContext';

/** ‹ Today › — step a day back/forward, or tap the date to pick any day. */
export default function DayBar() {
  const { day, isToday, canGoBack, canGoForward, minDay, setDay, shiftDay, goToday } = useSelectedDay();
  const [picking, setPicking] = useState(false);
  const full = day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={styles.bar}>
      <Pressable
        onPress={() => shiftDay(-1)}
        disabled={!canGoBack}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Previous day"
        style={({ pressed }) => [styles.arrow, !canGoBack && styles.off, pressed && styles.pressed]}
      >
        <Icon name="back" size={18} strokeWidth={2.2} />
      </Pressable>

      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel={`Showing ${full}. Choose another day`}
        style={({ pressed }) => [styles.mid, pressed && styles.pressed]}
      >
        <Icon name="calendar" size={16} strokeWidth={2} />
        <Txt style={styles.title}>{dayTitle(day)}</Txt>
        {!isToday ? (
          <Txt style={styles.sub}>{day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</Txt>
        ) : null}
      </Pressable>

      {!isToday ? (
        <Pressable
          onPress={goToday}
          accessibilityRole="button"
          style={({ pressed }) => [styles.today, pressed && styles.pressed]}
        >
          <Txt style={styles.todayText}>Today</Txt>
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => shiftDay(1)}
        disabled={!canGoForward}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Next day"
        style={({ pressed }) => [styles.arrow, !canGoForward && styles.off, pressed && styles.pressed]}
      >
        <Icon name="chevron" size={18} strokeWidth={2.2} />
      </Pressable>

      <DateSheet
        visible={picking}
        value={day}
        minimumDate={minDay}
        maximumDate={new Date()}
        onClose={() => setPicking(false)}
        onSet={setDay}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  off: { opacity: 0.3 },
  pressed: { opacity: 0.7 },
  mid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40 },
  title: { fontSize: 15, fontWeight: '600' },
  sub: { fontSize: 13, color: colors.label2 },
  today: { paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: colors.lime },
  todayText: { fontSize: 13, fontWeight: '600', color: colors.onLime },
});
