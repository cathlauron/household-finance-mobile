import React, { useRef } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, StyleProp, ViewStyle, TouchableOpacity as RNTouchableOpacity } from 'react-native';
import { reduceMotionNow } from '../reduceMotion';

// Version 2.2 (approved P1): the main buttons squeeze slightly while pressed (only here;
// see Tap.tsx for why not on every row).
const AnimatedTO = Animated.createAnimatedComponent(RNTouchableOpacity);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
import { Text } from './AppText';
import GradientFill from './GradientFill';
import { useTheme } from '../ThemeContext';
import { radii, spacing } from '../tokens';
import { hapticLight, hapticMedium } from '../haptics';
import { timedTap } from '../health/health';

type Props = {
  label: string;
  onPress: () => void;
  // primary = filled green (Save). destructive = red text link (Delete). quiet = grey text link (Cancel).
  // solidDanger = solid red block (final confirm of a destructive action).
  // outlineDanger = red outlined block (opens a destructive action).
  // secondary = grey block (paired Cancel next to a confirm button).
  variant?: 'primary' | 'destructive' | 'quiet' | 'solidDanger' | 'outlineDanger' | 'secondary';
  // compact = small inline button for list rows.
  size?: 'standard' | 'compact';
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

// V.4b: the one shared form-footer button (Save / Delete / Cancel).
// D3: added solidDanger, outlineDanger, secondary and the compact size.
export default function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'standard',
  loading = false,
  disabled = false,
  testID,
  accessibilityLabel,
  style,
}: Props) {
  const { colors } = useTheme();
  const isPrimary = variant === 'primary';
  const isSolidDanger = variant === 'solidDanger';
  const isOutlineDanger = variant === 'outlineDanger';
  const isSecondary = variant === 'secondary';
  const compact = size === 'compact';
  let textColor = colors.inkDim;
  if (isPrimary) textColor = colors.onButton;
  else if (isSolidDanger) textColor = '#FFFFFF';
  else if (variant === 'destructive' || isOutlineDanger) textColor = colors.error;
  const inactive = disabled || loading;
  const scale = useRef(new Animated.Value(1)).current;
  const squeeze = (to: number, ms: number) => Animated.timing(scale, { toValue: to, duration: ms, easing: EASE_OUT, useNativeDriver: true }).start();
  // B-058 (2026-10-29): a quick second tap (while the first one's save runs) is ignored, like
  // SheetBar's Save / Add (H-10). A tap more than 0.8 s later works again.
  const lastPressAt = useRef(0);
  return (
    <AnimatedTO
      activeOpacity={0.85}
      onPressIn={() => !reduceMotionNow() && squeeze(0.97, 110)}
      onPressOut={() => squeeze(1, 160)}
      testID={testID}
      onPress={() => {
        const now = Date.now();
        if (now - lastPressAt.current < 800) return;
        lastPressAt.current = now;
        if (isPrimary) hapticLight();
        if (isSolidDanger) hapticMedium();
        timedTap(testID, accessibilityLabel ?? label, onPress);
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.base,
        isPrimary && { backgroundColor: colors.buttonFill },
        isPrimary && styles.primary,
        isPrimary && { overflow: 'hidden' },
        variant === 'destructive' && styles.destructive,
        variant === 'quiet' && styles.quiet,
        isSolidDanger && styles.solidDanger,
        isOutlineDanger && [styles.outlineDanger, { borderColor: colors.error }],
        isSecondary && [styles.secondary, { backgroundColor: colors.navy3 }],
        compact && styles.compact,
        inactive && styles.inactive,
        style,
        { transform: [{ scale }] },
      ]}
    >
      {isPrimary && <GradientFill color={colors.buttonFill} strength={0.18} />}
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <Text
          style={[
            isPrimary
              ? styles.primaryText
              : variant === 'destructive'
              ? styles.destructiveText
              : isSolidDanger || isOutlineDanger
              ? styles.blockDangerText
              : styles.quietText,
            compact && styles.compactText,
            { color: textColor },
          ]}
        >
          {label}
        </Text>
      )}
    </AnimatedTO>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', minHeight: 36 },
  primary: { borderRadius: radii.pill, paddingVertical: spacing[12], marginBottom: spacing[10] },
  destructive: { paddingVertical: spacing[10], marginBottom: spacing[4] },
  quiet: { paddingVertical: spacing[8] },
  solidDanger: { backgroundColor: '#C81E43', borderRadius: radii[10], paddingVertical: spacing[12] },
  outlineDanger: { borderWidth: 1.5, borderRadius: radii[10], paddingVertical: spacing[12] },
  secondary: { borderRadius: radii[10], paddingVertical: spacing[12] },
  compact: { minHeight: 26, paddingVertical: spacing[4], paddingHorizontal: spacing[10] },
  inactive: { opacity: 0.6 },
  primaryText: { fontSize: 14, fontWeight: '700' },
  destructiveText: { fontSize: 13, fontWeight: '600' },
  blockDangerText: { fontSize: 14, fontWeight: '600' },
  quietText: { fontSize: 13 },
  compactText: { fontSize: 12 },
});