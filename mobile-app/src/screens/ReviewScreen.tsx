import React, { useLayoutEffect, useState } from 'react';
import { goToMain } from '../navigation/goToMain';
import { KeyboardAwareScrollView } from '../components/KeyboardAwareScrollView';
import { alertNotSaved } from '../messages';
import { View, ScrollView, StyleSheet, Alert } from 'react-native';
import { TouchableOpacity } from '../components/Tap';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../components/AppText';
import { headerButtonText } from '../navigation/LargeHeader';
import GradientFill from '../components/GradientFill';
import { useTheme } from '../ThemeContext';
import { useData } from '../DataContext';
import { accountCurrentBalance, formatPeso } from '../balanceProjection';
import { showMoney } from '../fx';
import { useHideAmounts } from '../hideAmounts';
import { approveRows, approveWithAccount, missingAccount } from '../reviewApprove';
import ReviewAccountSheet from '../components/ReviewAccountSheet';
import { showSaved } from '../components/SavedToast';
import { accountLabel } from '../transactionActions';
import type { ThemeColors } from '../theme';
import type { HouseholdModel, ManualTransaction, PaymentMethod } from '../types';

// Redesign: "To review", from the Finance Flow mockup. Spending whose category wasn't
// picked by hand (filled in by a rule, or imported) waits here. "Looks right" accepts
// it, "Change" opens the edit form, "Approve all" accepts everything at once. A row with no
// account is never accepted without asking which one (H-100, reviewApprove.ts).

export function reviewCount(model: HouseholdModel | null): number {
  return (model?.manualTransactions || []).filter((t) => t.needsReview).length;
}

export default function ReviewScreen() {
  const { colors } = useTheme();
  const { model, saveModel, getModel } = useData();
  const { hidden } = useHideAmounts(); // Home's eye: no balances in the note then
  const [asking, setAsking] = useState<ManualTransaction | null>(null);
  const navigation = useNavigation<any>();
  const styles = makeStyles(colors);
  const items = (model?.manualTransactions || []).filter((t) => t.needsReview).sort((a, b) => (a.date < b.date ? 1 : -1));

  // Always from the newest data, so nothing that came in meanwhile is lost.
  async function save(next: HouseholdModel): Promise<boolean> {
    try {
      await saveModel(next);
      return true;
    } catch {
      Alert.alert(...alertNotSaved('this change'));
      return false;
    }
  }

  function looksRight(t: ManualTransaction) {
    const now = getModel() ?? model;
    if (!now) return;
    if (missingAccount(now, t)) setAsking(t);
    else save(approveRows(now, [t.id]).model);
  }

  async function approveAll() {
    const now = getModel() ?? model;
    if (!now) return;
    const res = approveRows(now, items.map((t) => t.id));
    if (res.approved && !(await save(res.model))) return;
    if (!res.left) return;
    const need = `${res.left} still ${res.left === 1 ? 'needs' : 'need'} an account.`;
    showSaved(res.approved ? `${res.approved} approved. ${need}` : need, 'wallet-outline');
  }

  async function pickAccount(t: ManualTransaction, pm: PaymentMethod | null, takeOff: boolean) {
    setAsking(null);
    const now = getModel() ?? model;
    if (!now) return;
    const next = approveWithAccount(now, t.id, pm, takeOff);
    if (!(await save(next)) || !pm) return;
    const last4 = now.balanceAccounts[pm.type].find((x) => x.id === pm.accountId)?.last4;
    const balance = (m: HouseholdModel) => {
      const a = m.balanceAccounts[pm.type].find((x) => x.id === pm.accountId);
      return a ? showMoney(a, accountCurrentBalance(m, pm.type, a)) : '';
    };
    const [from, to] = [balance(now), balance(next)];
    showSaved(`${t.label} is on ${accountLabel(next, pm)}${last4 ? ` •••• ${last4}` : ''}.${from === to || hidden ? '' : ` ${from} → ${to}`}`);
  }

  useLayoutEffect(() => {
    navigation.setOptions({
      headerBackTitle: 'Transactions',
      headerRight: items.length
        ? () => (
            <TouchableOpacity onPress={approveAll} accessibilityRole="button">
              <Text style={[headerButtonText, { color: colors.gold }]}>Approve all</Text>
            </TouchableOpacity>
          )
        : undefined,
    });
  });

  // On both, so the account list closes smoothly after the last row too.
  const sheet = !!model && <ReviewAccountSheet model={model} txn={asking} onClose={() => setAsking(null)} onPick={pickAccount} />;
  if (items.length === 0) {
    return (
      <>
      <View style={styles.done}>
        <View style={styles.doneIcon}>
          <GradientFill match={styles.doneIcon} />
          <Ionicons name="checkmark" size={32} color={colors.gold} />
        </View>
        <Text style={styles.doneTitle}>All caught up</Text>
        <Text style={styles.doneSub}>New spending will show up here to check.</Text>
      </View>
      {sheet}
      </>
    );
  }

  return (
    <>
    <KeyboardAwareScrollView pageBounce contentContainerStyle={styles.content}>
      <Text style={styles.intro}>Check the category on new spending. One tap if it's right.</Text>
      {items.map((t) => (
        <View key={t.id} style={styles.card}>
          <GradientFill match={styles.card} />
          <View style={styles.top}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{t.label}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[t.date, model ? accountLabel(model, t.paymentMethod) : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={[styles.amount, { color: t.direction === 'in' ? colors.positive : colors.negative }]}>
              {t.direction === 'in' ? '+' : '−'}
              {formatPeso(t.amount)}
            </Text>
          </View>
          <View style={styles.catRow}>
            <Text style={styles.catLabel}>Category</Text>
            <Text style={styles.catValue}>{t.category || 'Uncategorized'}</Text>
          </View>
          {!!t.reviewWhy && <Text style={styles.why}>{t.reviewWhy}</Text>}
          <View style={styles.buttons}>
            <TouchableOpacity style={[styles.btn, { backgroundColor: colors.buttonFill }]} onPress={() => looksRight(t)} accessibilityRole="button">
              <GradientFill color={colors.buttonFill} strength={0.18} />
              <Text style={[styles.btnText, { color: colors.onButton }]}>Looks right</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: colors.accentTint }]}
              onPress={() => goToMain(navigation, { screen: 'Transactions', params: { editId: t.id, editNonce: Date.now() } })}
              accessibilityRole="button"
            >
              <GradientFill match={[styles.btn, { backgroundColor: colors.accentTint }]} />
              <Text style={[styles.btnText, { color: colors.gold }]}>Change</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </KeyboardAwareScrollView>
    {sheet}
    </>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    content: { paddingHorizontal: 16, paddingBottom: 40 },
    intro: { fontSize: 15, color: colors.inkDim, marginBottom: 16, marginLeft: 4 },
    card: { backgroundColor: colors.navy3, borderRadius: 12, padding: 16, marginBottom: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { fontSize: 17, fontWeight: '600', color: colors.ink },
    meta: { fontSize: 13, color: colors.inkDim, marginTop: 1 },
    amount: { fontSize: 17, fontWeight: '600' },
    catRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy4 },
    catLabel: { fontSize: 15, color: colors.inkDim },
    catValue: { fontSize: 15, fontWeight: '600', color: colors.ink },
    why: { fontSize: 13, color: colors.inkDim, marginTop: 4 },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
    btn: { overflow: 'hidden', flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    btnText: { fontSize: 15, fontWeight: '600' },
    done: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, paddingBottom: 120 },
    doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
    doneTitle: { fontSize: 22, fontWeight: '700', color: colors.ink },
    doneSub: { fontSize: 15, color: colors.inkDim, marginTop: 6, textAlign: 'center' },
  });
}
