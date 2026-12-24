import React from 'react';
import { StyleSheet, View } from 'react-native';
import { TouchableOpacity } from './Tap';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Text } from './AppText';
import GradientFill from './GradientFill';
import { useTheme } from '../ThemeContext';
import { formatPeso } from '../balanceProjection';
import { isCancelled, monthlyCost } from '../subscriptions';
import type { Bill } from '../types';

// The pieces To-Pay's lists (All, Bills, Debts, Loans) share, so they look the same
// (Cath, 2026-12-24, mockup to-pay-cleaner B).

export const pesoShort = (n: number) => formatPeso(n).replace(/\.00$/, '');

// A section's name, with what it adds up to on the right. "Past due" is red.
export function PaySectionHeader({ title, total }: { title: string; total?: number }) {
  const { colors } = useTheme();
  const late = title === 'Overdue' || title === 'Past due';
  return (
    <View style={styles.head}>
      <Text accessibilityRole="header" style={[styles.headText, { color: late ? colors.negative : colors.ink }]}>{late ? 'Past due' : title}</Text>
      {typeof total === 'number' && <Text style={[styles.headTotal, { color: colors.inkDim }]}>{pesoShort(total)}</Text>}
    </View>
  );
}

// Opens the Subscriptions page. Nothing when there are none.
export function SubscriptionsRow({ bills, testID }: { bills: Bill[]; testID: string }) {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const subs = bills.filter((b) => b.isSubscription);
  if (subs.length === 0) return null;
  // B-143: the same sum as the Subscriptions page (yearly ones spread over 12 months).
  const live = subs.filter((b) => !isCancelled(b));
  const look = [styles.subs, { backgroundColor: colors.navy3 }];
  return (
    <TouchableOpacity style={look} onPress={() => navigation.navigate('Subscriptions')} accessibilityRole="button" testID={testID}>
      <GradientFill match={look} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.subsName, { color: colors.ink }]}>Subscriptions</Text>
        <Text style={[styles.subsSub, { color: colors.inkDim }]}>{live.length} active · {pesoShort(live.reduce((s, b) => s + monthlyCost(b), 0))} a month</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.inkFaint} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginHorizontal: 4, marginBottom: 8 },
  headText: { fontSize: 15, fontWeight: '700' },
  headTotal: { fontSize: 15 },
  subs: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 16, marginBottom: 20, borderRadius: 12, overflow: 'hidden' },
  subsName: { fontSize: 17, fontWeight: '500' },
  subsSub: { fontSize: 13, marginTop: 1 },
});
