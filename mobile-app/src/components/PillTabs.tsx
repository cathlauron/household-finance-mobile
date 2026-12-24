import React from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { TouchableOpacity } from './Tap';
import { Text } from './AppText';
import { useTheme } from '../ThemeContext';
import { hapticSelection } from '../haptics';

// Cath, 2026-12-24 (mockup to-pay-cleaner B): All, Bills, Debts and Loans as round buttons, the
// chosen one filled with the accent colour. The fill follows the page as you swipe (`progress`
// from SlidingPages): it fades from one button to the next with your finger.

type Option<T extends string> = { id: T; label: string; testID?: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (id: T) => void;
  accessibilityLabel?: string;
  progress: SharedValue<number>;
};

export default function PillTabs<T extends string>({ options, value, onChange, accessibilityLabel, progress }: Props<T>) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={styles.row}>
      {options.map((opt, k) => (
        <Pill
          key={opt.id}
          label={opt.label}
          testID={opt.testID}
          on={opt.id === value}
          index={k}
          progress={progress}
          onPress={() => {
            if (opt.id === value) return;
            hapticSelection();
            onChange(opt.id);
          }}
        />
      ))}
    </View>
  );
}

function Pill({ label, testID, on, index, progress, onPress }: { label: string; testID?: string; on: boolean; index: number; progress: SharedValue<number>; onPress: () => void }) {
  const { colors } = useTheme();
  const fill = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(progress.value - index)) }), [index, progress]);
  return (
    <TouchableOpacity testID={testID} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} activeOpacity={0.7} onPress={onPress} style={[styles.pill, { backgroundColor: colors.navy3 }]}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      {/* The filled look on top, with its own label, so the words change colour with the fill. */}
      <Reanimated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[StyleSheet.absoluteFill, styles.fill, { backgroundColor: colors.buttonFill }, fill]}>
        <Text style={[styles.label, { color: colors.onButton }]}>{label}</Text>
      </Reanimated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fill: { alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '600' },
});
