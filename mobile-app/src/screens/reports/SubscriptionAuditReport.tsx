// ============================================================
// Household Finance App — Subscription Audit report
// ============================================================
// Surfaces every recurring bill (monthly/annual/custom — one-time
// bills are excluded, since they're not "subscriptions") ranked by
// monthly-equivalent cost, so subscriptions and recurring charges
// are easy to see and compare at a glance.
//
// Monthly-equivalent cost is derived from the bill's newest
// price (subscriptions.ts, B-143): yearly ones over 12 months,
// weekly ones 52 times a year, and so on. Cancelled
// subscriptions are left out.
// ============================================================

import React from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Text } from '../../components/AppText';
import { useData } from '../../DataContext';
import { useTheme } from '../../ThemeContext';
import { formatPeso } from '../../balanceProjection';
import { everyLabel, isCancelled, monthlyCost } from '../../subscriptions';
import type { Bill } from '../../types';
import Card from '../../components/Card';
import { PullToRefreshScrollView } from '../../PullToRefreshScrollView';

type AuditRow = {
  bill: Bill;
  monthlyCost: number;
  recurLabel: string;
};

function recurLabel(bill: Bill): string {
  return everyLabel(bill) || 'Monthly';
}

export default function SubscriptionAuditReport() {
  const { model, loading } = useData();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  if (loading || !model) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  const rows: AuditRow[] = (model.bills || [])
    .filter((b) => b.recurringType !== 'onetime' && !isCancelled(b))
    .map((b) => ({
      bill: b,
      monthlyCost: monthlyCost(b),
      recurLabel: recurLabel(b),
    }))
    .filter((r) => r.monthlyCost > 0)
    .sort((a, b) => b.monthlyCost - a.monthlyCost);

  const totalMonthly = rows.reduce((s, r) => s + r.monthlyCost, 0);
  const totalAnnual = totalMonthly * 12;
  const maxMonthly = rows.length > 0 ? rows[0].monthlyCost : 0;

  return (
    <PullToRefreshScrollView  style={styles.container} contentContainerStyle={styles.contentContainer}>
      <Card>
        <Text style={styles.cardLabel}>Subscription Audit</Text>
        <Text style={styles.subLabel}>
          Recurring bills ranked by monthly-equivalent cost.
        </Text>
        <View style={styles.statRow}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Monthly total</Text>
            <Text style={styles.statValue}>{formatPeso(totalMonthly)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Annualized</Text>
            <Text style={[styles.statValue, { color: colors.orange }]}>{formatPeso(totalAnnual)}</Text>
          </View>
        </View>
      </Card>

      <Card>
        <Text style={styles.cardLabel}>Recurring bills ({rows.length})</Text>
        {rows.length === 0 ? (
          <Text style={styles.emptyText}>
            No recurring bills with a logged amount yet.
          </Text>
        ) : (
          rows.map((r) => {
            const pct = maxMonthly > 0 ? (r.monthlyCost / maxMonthly) * 100 : 0;
            return (
              <View key={r.bill.id} style={styles.billRow}>
                <View style={styles.billHeaderRow}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.billName} numberOfLines={1}>
                      {r.bill.name || 'Untitled bill'}
                    </Text>
                    <Text style={styles.billMeta} numberOfLines={1}>
                      {(r.bill.category || 'Uncategorized')} · {r.recurLabel}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.billAmount}>{formatPeso(r.monthlyCost)}/mo</Text>
                    <Text style={styles.billAmountSub}>{formatPeso(r.monthlyCost * 12)}/yr</Text>
                  </View>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` }]} />
                </View>
              </View>
            );
          })
        )}
      </Card>
    </PullToRefreshScrollView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    contentContainer: { padding: 14, paddingBottom: 32 },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy1 },
    cardLabel: {
      fontSize: 13,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 1,
      color: colors.inkDim,
      marginBottom: 8,
    },
    subLabel: { fontSize: 13, color: colors.inkFaint, marginBottom: 12, lineHeight: 17 },
    statRow: { flexDirection: 'row', justifyContent: 'space-between' },
    statBox: { flex: 1 },
    statLabel: { fontSize: 13, color: colors.inkFaint, marginBottom: 2 },
    statValue: { fontSize: 15, fontWeight: '700', color: colors.ink },
    emptyText: { fontSize: 13, color: colors.inkFaint },
    billRow: { marginTop: 12 },
    billHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
    billName: { fontSize: 13, color: colors.ink, fontWeight: '600' },
    billMeta: { fontSize: 13, color: colors.inkFaint, marginTop: 1 },
    billAmount: { fontSize: 13, color: colors.ink, fontWeight: '700' },
    billAmountSub: { fontSize: 13, color: colors.inkFaint, marginTop: 1 },
    progressTrack: { height: 8, borderRadius: 999, backgroundColor: colors.navy4, overflow: 'hidden' },
    progressFill: { height: '100%', backgroundColor: colors.orange, borderRadius: 999 },
  });
}
