import { drew } from '../health/steps';
import React from 'react';
import { Alert, SafeAreaView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Text } from '../components/AppText';
import CountingText from '../components/CountingText';
import GradientFill from '../components/GradientFill';
import PayRow from '../components/PayRow';
import { PaySectionHeader, SubscriptionsRow, pesoShort } from '../components/PayListParts';
import SwipeableRow from '../components/SwipeableRow';
import { PullToRefreshScrollView } from '../PullToRefreshScrollView';
import { useTheme } from '../ThemeContext';
import { useData } from '../DataContext';
import { useToday } from '../useToday';
import { useArrivalWatch } from '../useArrival';
import { formatPeso } from '../balanceProjection';
import { dateText } from '../dateUtils';
import { alertNotDeleted } from '../messages';
import { withoutBill, withoutDebt, withoutLoan } from '../deleteRecords';
import { dueWords, toPayList, type ToPayEntry } from '../toPayList';
import { payNow } from '../payNow';

// Cath, 2026-12-24 (picked "One list, urgent first", mockup to-pay-cleaner B): everything to
// pay in one list. Past due first, then this week, then what comes after, with one total. Pay
// on a row opens the pay sheet; tapping the row opens its page, as on the other lists.

function AllToPayScreen() {
  drew('All to pay');
  // Redrawn when the date changes, so Past due and "Due today" are right the next morning.
  const today = useToday();
  const { colors } = useTheme();
  const { model, saveModel, getModel } = useData();
  const navigation = useNavigation<any>();
  const styles = React.useMemo(() => makeStyles(colors), [colors]);
  const list = React.useMemo(() => (model ? toPayList(model, new Date(today + 'T00:00:00')) : null), [model, today]);
  // What's on the list: a new one lights up, and one just paid moves down smoothly.
  const ids = React.useMemo(
    () => (model && list ? [...model.bills.map((b) => b.id), ...model.debts.map((d) => d.id), ...(model.loans || []).filter((l) => l.direction !== 'lent').map((l) => l.id), ...list.paid.map((p) => `paid:${p.key}`)] : []),
    [model, list]
  );
  const { arrived, watch } = useArrivalWatch(ids, 'all');
  if (!model || !list) return <SafeAreaView style={styles.container} />;

  function confirmDelete(e: ToPayEntry) {
    const what = e.kind === 'bill' ? 'bill' : e.kind === 'debt' ? 'debt' : 'loan';
    Alert.alert(`Delete this ${what}?`, `Deletes the ${what} and all payment history. Cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          // The newest data, not the data from when the pop-up opened.
          const latest = getModel() ?? model;
          if (!latest) return;
          const next = e.kind === 'bill' ? withoutBill(latest, e.id) : e.kind === 'debt' ? withoutDebt(latest, e.id) : withoutLoan(latest, e.id);
          saveModel(next).catch(() => Alert.alert(...alertNotDeleted(`this ${what}`)));
        },
      },
    ]);
  }

  const { stillToPay, paidTotal, leftCount } = list;
  const share = paidTotal + stillToPay > 0 ? paidTotal / (paidTotal + stillToPay) : 0;
  const words =
    stillToPay <= 0 && paidTotal <= 0 ? 'Nothing due this month' : `${pesoShort(paidTotal)} paid · ${leftCount > 0 ? `${leftCount} left` : 'nothing left'}`;

  const row = (e: ToPayEntry, i: number) => {
    const plan = e.kind === 'plan';
    const note = e.months > 1 ? `${e.months} unpaid, ${pesoShort(e.owed)}` : e.full !== undefined ? `of ${pesoShort(e.full)}` : undefined;
    const it = (
      <PayRow
        testID={`all-row-${e.itemId || e.id}`}
        glow={arrived === e.id && !plan}
        addedBy={e.addedBy}
        title={e.title}
        sub={`${dueWords(e.due, e.late, new Date(today + 'T00:00:00'), e.regular ? 'Send' : 'Due')} · ${e.kindLabel}`}
        amount={pesoShort(e.amount)}
        amountNote={note}
        amountColor={e.late ? colors.negative : colors.ink}
        divider={i > 0}
        priority={e.priority}
        // A trip item is paid on its trip, where the rest of the trip's budget is.
        onPress={() => (plan ? navigation.navigate('Travel', { tripId: e.id, backTitle: 'To-Pay' }) : navigation.navigate('PayDetail', { kind: e.kind, id: e.id }))}
        onPay={plan ? undefined : () => payNow(e.kind as 'bill' | 'debt' | 'loan', e.id)}
        payLabel={e.regular ? 'Send' : 'Pay'}
        payTestID={`pay-now-${e.id}`}
      />
    );
    return plan ? (
      <React.Fragment key={e.key}>{it}</React.Fragment>
    ) : (
      <SwipeableRow key={e.key} enabled={Boolean(model.settings.swipeToDeleteEnabled)} onDelete={() => confirmDelete(e)} testID={`all-swipe-${e.id}`} flat>
        {it}
      </SwipeableRow>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <PullToRefreshScrollView contentContainerStyle={styles.content}>
        {watch}
        <View style={[styles.group, styles.card]} testID="all-summary">
          <GradientFill match={[styles.group, styles.card]} />
          <Text style={styles.label}>Still to pay this month</Text>
          <CountingText style={[styles.total, stillToPay <= 0 && { color: colors.inkDim }]} value={stillToPay} format={formatPeso} testID="all-total" />
          <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.fill, { width: `${Math.round(share * 1000) / 10}%` }]} />
          </View>
          <Text style={styles.words} testID="all-words">{words}</Text>
        </View>

        <SubscriptionsRow bills={model.bills} testID="all-subscriptions" />

        {list.sections.length === 0 && <Text style={styles.empty}>{list.paid.length > 0 ? 'All paid. Nothing else is waiting.' : 'Nothing to pay yet. Tap + to add a bill, a debt or a loan.'}</Text>}

        {list.sections.map((s) => (
          <View key={s.id} style={styles.section} testID={`all-section-${s.id}`}>
            <PaySectionHeader title={s.title} total={s.total} />
            <View style={styles.group}>
              <GradientFill match={styles.group} />
              {s.items.map(row)}
            </View>
          </View>
        ))}

        {list.paid.length > 0 && (
          <View style={styles.section} testID="all-section-paid">
            <PaySectionHeader title="Paid this month" total={paidTotal} />
            <View style={styles.group}>
              <GradientFill match={styles.group} />
              {list.paid.map((p, i) => (
                <PayRow
                  key={p.key}
                  testID={`all-paid-${p.id}`}
                  title={p.title}
                  sub={`${p.paidOff ? 'Fully paid off' : p.regular ? 'Sent' : 'Paid'} ${dateText(new Date(p.on + 'T00:00:00'))}`}
                  amount={pesoShort(p.amount)}
                  amountColor={colors.inkDim}
                  paid
                  divider={i > 0}
                  addedBy={p.by}
                  onPress={() => navigation.navigate('PayDetail', { kind: p.kind, id: p.id })}
                />
              ))}
            </View>
          </View>
        )}
      </PullToRefreshScrollView>
    </SafeAreaView>
  );
}

export default React.memo(AllToPayScreen);

function makeStyles(colors: any) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
    group: { backgroundColor: colors.navy3, borderRadius: 12, overflow: 'hidden' },
    card: { padding: 16, marginBottom: 12 },
    label: { fontSize: 14, color: colors.inkDim },
    total: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.4, color: colors.ink },
    track: { height: 8, borderRadius: 4, backgroundColor: colors.navy1, overflow: 'hidden', marginTop: 10 },
    fill: { height: 8, borderRadius: 4, backgroundColor: colors.gold },
    words: { fontSize: 14, color: colors.inkDim, marginTop: 8 },
    section: { marginBottom: 20 },
    empty: { fontSize: 15, color: colors.inkDim, textAlign: 'center', marginVertical: 12 },
  });
}
