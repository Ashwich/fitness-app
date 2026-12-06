import { SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import { colors, space } from '../theme/opengym';
import { useKeyboardPad } from './ui';

export const ScreenContainer = ({ children, noPadding = false }) => {
  // Android: keep fields above the keyboard.
  const kb = useKeyboardPad();
  return (
    <SafeAreaView style={styles.safeArea} onLayout={kb.onLayout}>
      {noPadding ? (
        <View style={[styles.fill, kb.pad ? { paddingBottom: kb.pad } : null]}>{children}</View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          style={[styles.fill, kb.pad ? { marginBottom: kb.pad } : null]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  fill: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingVertical: 20,
    paddingHorizontal: 0,
    gap: space.cardGap,
    backgroundColor: colors.bg,
  },
});
