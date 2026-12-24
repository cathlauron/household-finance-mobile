import { drew } from '../health/steps';
import React, { useCallback, useState, useEffect } from 'react';
import { StyleSheet, SafeAreaView } from 'react-native';
import { useTheme } from '../ThemeContext';
import SlidingPages from '../components/SlidingPages';
import { useNavigation } from '@react-navigation/native';
import { TAB_ORDER } from '../navigation/tabDrag';
import { setToPaySub } from '../fabActions';
import { closeOpenSwipeRows } from '../components/SwipeableRow';
import { useStickyState } from '../stickyState';
import BillsScreen from './BillsScreen';
import DebtsScreen from './DebtsScreen';
import LoansScreen from './LoansScreen';
import AllToPayScreen from './AllToPayScreen';
import PayNowHost from '../components/PayNowHost';
import { subscribeToOpenBillRequest, OpenBillRequest } from '../openBillRequest';
import { subscribeToOpenDebtRequest, OpenDebtRequest } from '../openDebtRequest';
import { subscribeToOpenLoanRequest, OpenLoanRequest } from '../openLoanRequest';
import { subscribeToToPayTabRequest, consumePendingToPayTab } from '../openToPayTabRequest';

type SubTab = 'all' | 'bills' | 'debts' | 'loans';

// The reminder (bill id) that last opened this screen on Bills.
let lastHandledOpenBillId: string | undefined;

// Cath, 2026-12-24 (picked "One list, urgent first", mockup to-pay-cleaner B): To-Pay opens on
// everything together; Bills, Debts and Loans show only their own kind.
const TOPAY_TABS: { id: SubTab; label: string; testID: string }[] = [
  { id: 'all', label: 'All', testID: 'topay-tab-all' },
  { id: 'bills', label: 'Bills', testID: 'topay-tab-bills' },
  { id: 'debts', label: 'Debts', testID: 'topay-tab-debts' },
  { id: 'loans', label: 'Loans', testID: 'topay-tab-loans' },
];

interface ToPayScreenProps {
  initialOpenBillId?: string;
}

function ToPayScreen({ initialOpenBillId }: ToPayScreenProps) {
  drew('To-Pay');
  const { colors } = useTheme();
  const [activeSubTab, setActiveSubTab] = useStickyState<SubTab>('toPay.sub', 'all');
  const [swipeOpenRequest, setSwipeOpenRequest] = useState<OpenBillRequest | null>(null);
  const [swipeOpenDebtRequest, setSwipeOpenDebtRequest] = useState<OpenDebtRequest | null>(null);
  const [swipeOpenLoanRequest, setSwipeOpenLoanRequest] = useState<OpenLoanRequest | null>(null);

  // Made once, so the lists aren't redrawn just because these were made again.
  const debtOpened = useCallback(() => setSwipeOpenDebtRequest(null), []);
  const loanOpened = useCallback(() => setSwipeOpenLoanRequest(null), []);

  // B.14: a subscription-reminder deep-link always means "open the Bills
  // sub-tab", regardless of whichever sub-tab was last active.
  // Only once per reminder: if this screen is rebuilt later with the same id still
  // attached, it must not jump back to Bills.
  useEffect(() => {
    if (initialOpenBillId && initialOpenBillId !== lastHandledOpenBillId) {
      lastHandledOpenBillId = initialOpenBillId;
      setActiveSubTab('bills');
    }
  }, [initialOpenBillId]);

  // Swiping a Bill-sourced transaction on TransactionsScreen fires this —
  // same "always land on Bills" behavior as the notification deep-link,
  // but via a fresh in-memory request instead of a navigation param, so it
  // works without remounting the tab bar and works on repeat swipes too.
  useEffect(() => {
    return subscribeToOpenBillRequest((request) => {
      setSwipeOpenRequest(request);
      setActiveSubTab('bills');
    });
  }, []);
  useEffect(() => {
    return subscribeToOpenDebtRequest((request) => {
      setSwipeOpenDebtRequest(request);
      setActiveSubTab('debts');
    });
  }, []);
  useEffect(() => {
    return subscribeToOpenLoanRequest((request) => {
      setSwipeOpenLoanRequest(request);
      setActiveSubTab('loans');
    });
  }, []);
  // Home's Amount Owed card: "just show me this sub-tab". Also clears any
  // old "open this item" request so a previously viewed item doesn't reopen.
  useEffect(() => {
    function showTab(tab: SubTab) {
      setSwipeOpenRequest(null);
      setSwipeOpenDebtRequest(null);
      setSwipeOpenLoanRequest(null);
      setActiveSubTab(tab);
    }
    const pending = consumePendingToPayTab();
    if (pending) showTab(pending);
    return subscribeToToPayTabRequest(showTab);
  }, []);
  // Redesign: tell the floating + which list is showing, so it adds the right thing.
  useEffect(() => {
    setToPaySub(activeSubTab);
    closeOpenSwipeRows();
  }, [activeSubTab]);
  // (The Bill | Debt | Loan switch forms live in navigation/PaySwitchHost.tsx.)
  const styles = makeStyles(colors);
  // Version 2.1: swipe between Bills, Debts and Loans. Smoothness 2026-10-23 (Cath picked
  // "follows your finger"): the pages now slide with your finger, and past Loans or Bills
  // they bounce instead of jumping to Plan / Transactions (use the tab bar for those).
  // Changed the same afternoon (Cath): past Loans / before Bills the next main tab comes in
  // with your finger and you land there, like swiping between tabs.
  const navigation = useNavigation<any>();
  const toPayIndex = TAB_ORDER.indexOf('To-Pay');
  return (
    <SafeAreaView style={styles.container}>
      <SlidingPages<SubTab>
        testID="topay-pages"
        accessibilityLabel="Show"
        pills
        options={TOPAY_TABS}
        value={activeSubTab}
        onChange={setActiveSubTab}
        switcherWrapStyle={styles.switcherRow}
        edgeToTabs={{ index: toPayIndex, count: TAB_ORDER.length, go: (d) => navigation.navigate(TAB_ORDER[toPayIndex + d]) }}
        renderPage={(id) =>
          id === 'all' ? (
            <AllToPayScreen />
          ) : id === 'bills' ? (
            <BillsScreen
              openBillId={swipeOpenRequest ? swipeOpenRequest.billId : initialOpenBillId}
              openBillNonce={swipeOpenRequest ? swipeOpenRequest.nonce : undefined}
            />
          ) : id === 'debts' ? (
            <DebtsScreen
              openDebtId={swipeOpenDebtRequest ? swipeOpenDebtRequest.debtId : undefined}
              openDebtNonce={swipeOpenDebtRequest ? swipeOpenDebtRequest.nonce : undefined}
              onOpenHandled={debtOpened}
            />
          ) : (
            <LoansScreen
              openLoanId={swipeOpenLoanRequest ? swipeOpenLoanRequest.loanId : undefined}
              openLoanNonce={swipeOpenLoanRequest ? swipeOpenLoanRequest.nonce : undefined}
              onOpenHandled={loanOpened}
            />
          )
        }
      />
      {/* The pay sheet behind Pay on the rows. */}
      <PayNowHost />
    </SafeAreaView>
  );
}
// 2026-12-23 (Cath: To-Pay lags): redrawn only when something it shows changed. Before, every
// switch between Bills, Debts and Loans, and every move to another tab, redrew all three lists.
export default React.memo(ToPayScreen);

function makeStyles(colors: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    switcherRow: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 4,
    },
  });
}
