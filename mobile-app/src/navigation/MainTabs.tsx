import React, { useEffect } from 'react';
import { goToMain } from './goToMain';
import { InteractionManager } from 'react-native';
import { SwipeTabs } from './swipeTabs';
import { TAB_ORDER } from './tabDrag';
import { warmCalendarSettings } from '../calendarSettings';
import { View, Platform, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useFabSide } from '../fabSide';
import { useToPaySub, requestToPayAdd } from '../fabActions';
import { hapticLight } from '../haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator, BottomTabNavigationOptions, BottomTabBar } from '@react-navigation/bottom-tabs';

import { Ionicons } from '@expo/vector-icons';
import HomeScreen from '../screens/HomeScreen';
import TransactionsScreen from '../screens/TransactionsScreen';
import ToPayScreen from '../screens/ToPayScreen';
import PlanScreen from '../screens/PlanScreen';
import { useTheme } from '../ThemeContext';
import { getSharedHeaderOptions } from './headerOptions';
import TabPage from './TabPage';
import PaySwitchHost from './PaySwitchHost';
import { QuietWhenHidden, useData } from '../DataContext';
import { SHEET_CLOSE_WAIT, SharedSheetHost } from '../components/BottomSheet';
import { expectArrival } from '../arrivalFocus';
import { buildTransactionsList } from '../transactions';
import GradientFill from '../components/GradientFill';


// Smoothness 2026-10-23 (Cath: the bottom tabs follow your finger): a swipe brings the next
// tab in under your finger, so it has to be built already. Once the app has settled after
// opening, the other tabs are built quietly in the background (once).
const PRELOAD_GAP_MS = 300;
function PreloadTabs({ navigation }: { navigation: any }) {
  useEffect(() => {
    // Once settled, or after 1.5 s at the latest: something that keeps moving (an endless
    // animation on a slower phone or the web) can keep the app from ever counting as
    // settled, and a swipe would then bring in an empty page (frame recorder, 10-23).
    // Smoothness sweep 2026-10-26 (jank reviewer): one tab at a time, nearest first, with a
    // pause between, instead of all of them in one go (a short freeze just after opening).
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const build = () => {
      if (done) return;
      done = true;
      const state = navigation.getState?.();
      const here = state ? TAB_ORDER.indexOf(state.routes[state.index]?.name) : 0;
      const order = TAB_ORDER.map((name, i) => ({ name, d: Math.abs(i - Math.max(0, here)) }))
        .filter((t) => t.d > 0)
        .sort((a, b) => a.d - b.d);
      order.forEach((t, i) => timers.push(setTimeout(() => navigation.preload?.(t.name), i * PRELOAD_GAP_MS)));
    };
    // The calendar's saved layout, read now so it opens without redrawing.
    warmCalendarSettings();
    const h = InteractionManager.runAfterInteractions(build);
    const t = setTimeout(build, 1500);
    return () => {
      h.cancel();
      clearTimeout(t);
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

const Tab = createBottomTabNavigator();
function TabIcon({
  focused,
  color,
  size,
  on,
  off,
}: {
  focused: boolean;
  color: string;
  size: number;
  on: React.ComponentProps<typeof Ionicons>['name'];
  off: React.ComponentProps<typeof Ionicons>['name'];
}) {
  // Redesign: the old small underline under the active tab is gone. The floating bar
  // shows the active tab with a filled icon and the accent colour instead.
  return (
    <View style={{ alignItems: 'center' }}>
      <Ionicons name={focused ? on : off} size={size + 2} color={color} />
    </View>
  );
}
// Redesign: the floating + button. It sits just above the tab bar, near the thumb
// (right by default, left if chosen in Settings › Appearance), on every tab. Tapping it
// opens Transactions with the "New transaction" sheet already up.
const TAB_BAR_HEIGHT = 68;
// On To-Pay it adds whatever is showing there (bill, debt or loan) instead.
const TOPAY_ADD_LABEL = { all: 'Add a bill, debt or loan', bills: 'Add a bill', debts: 'Add a debt', loans: 'Add a loan' } as const;
// Which tab is showing, kept outside MainTabs. If MainTabs itself re-rendered on every
// tab change, the tab navigator would restart its slide halfway and the old screen would
// vanish instantly (the "pop"). Only the + button listens to this.
let currentTab = 'Home';
const tabListeners = new Set<() => void>();
function setCurrentTab(name: string) {
  if (name === currentTab) return;
  currentTab = name;
  tabListeners.forEach((l) => l());
}
function useCurrentTab(): string {
  return React.useSyncExternalStore(
    (l) => {
      tabListeners.add(l);
      return () => {
        tabListeners.delete(l);
      };
    },
    () => currentTab
  );
}

// Version 2.2 (Cath: + on Home still felt laggy): on Home, + opens the New transaction
// form right where you are, instead of first switching to the Transactions tab and
// drawing its whole list. The form is kept ready after the first time, so it opens at
// once. Cath: after Add it then goes to Transactions, so you see the new entry slide in
// there. On the Transactions tab itself, + works as before.
const QUICK_ADD_READY_MS = 1500;
let quickAddOpen: (() => void) | null = null;
function QuickAdd() {
  const navigation = useNavigation<any>();
  const { getModel } = useData();
  const [nonce, setNonce] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  // H-76 (Cath, 2026-11-14: the lag is when a form opens): the form used to be built on the
  // first tap of +, which made that first opening several times slower than the next ones.
  // Now it is built quietly a moment after the app has settled, so the first tap is as quick.
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => setReady(true), QUICK_ADD_READY_MS);
    });
    return () => {
      task.cancel();
      if (timer) clearTimeout(timer);
    };
  }, []);
  React.useEffect(() => {
    quickAddOpen = () => {
      const m = getModel();
      if (m) expectArrival('txn', buildTransactionsList(m).map((t) => t.id));
      setOpen(true);
      setNonce(Date.now());
    };
    return () => {
      quickAddOpen = null;
    };
  }, []);
  if (!nonce && !ready) return null;
  return (
    // Takes no room on the screen: only its pop-up form shows.
    <View pointerEvents="box-none" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
      <QuietWhenHidden active={open}>
        <TransactionsScreen
          formOnly
          addNonceProp={nonce}
          onFormOpened={() => setOpen(true)}
          onFormClosed={() => setOpen(false)}
          // Cath: after Add, land on Transactions to see the new entry slide in.
          // Cath: the form slid away while Transactions was already showing (a flash of it).
          // Now the form finishes sliding away first, then Transactions shows.
          onAdded={() => setTimeout(() => goToMain(navigation, { screen: 'Transactions' }), SHEET_CLOSE_WAIT)}
        />
      </QuietWhenHidden>
    </View>
  );
}

function AddFab({ bottom }: { bottom: number }) {
  const activeTab = useCurrentTab();
  const { colors } = useTheme();
  const side = useFabSide();
  const toPaySub = useToPaySub();
  const navigation = useNavigation<any>();
  const onToPay = activeTab === 'To-Pay';
  // Plan has its own + on each page, so the floating + isn't shown there.
  if (activeTab === 'Plan') return null;
  return (
    <Pressable
      testID="add-transaction-fab"
      accessibilityRole="button"
      accessibilityLabel={onToPay ? TOPAY_ADD_LABEL[toPaySub] : 'Add a transaction'}
      onPress={() => {
        hapticLight();
        if (onToPay) requestToPayAdd();
        else if (activeTab !== 'Transactions' && quickAddOpen) quickAddOpen();
        else goToMain(navigation, { screen: 'Transactions', params: { addNonce: Date.now() } });
      }}
      style={({ pressed }) => [
        fabStyles.fab,
        side === 'left' ? { left: 18 } : { right: 18 },
        {
          bottom,
          backgroundColor: colors.accentTint,
          borderColor: `${colors.gold}40`,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    >
      <GradientFill kind="tint" color={colors.accentTint} radius={30} />
      <Ionicons name="add" size={32} color={colors.gold} />
    </Pressable>
  );
}

const fabStyles = StyleSheet.create({
  fab: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
      default: { elevation: 6 },
    }),
  },
});

type MainTabsProps = {
  username: string;
  onLock: () => void;
  onSignOut?: () => void;
  initialOpenBillId?: string;
};
export default function MainTabs({ username, initialOpenBillId }: MainTabsProps) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarBottom = Math.max(insets.bottom, 12);
  // Set before the first draw so the + button knows the starting tab.
  const startTab = initialOpenBillId ? 'To-Pay' : 'Home';
  const startedRef = React.useRef(false);
  if (!startedRef.current) {
    startedRef.current = true;
    currentTab = startTab;
  }
  const screenListeners = React.useCallback(
    ({ route }: { route: { name: string } }) => ({ focus: () => setCurrentTab(route.name) }),
    []
  );
  // Built once (until the theme or screen size changes), so switching tabs doesn't hand
  // the navigator a brand-new set of options and redraw every tab.
  const screenOptions = React.useMemo<BottomTabNavigationOptions>(() => ({
        sceneStyle: { backgroundColor: 'transparent' },
        ...getSharedHeaderOptions(colors),
        // The tab's large title is drawn by TabPage (so it fades with its page); the
        // navigator's own header slot stays empty.
        header: () => null,
        // Redesign: a rounded bar that floats a little above the bottom edge, like the
        // Finance Flow mockups. It stays part of the layout (not drawn over the screen),
        // so no screen's content ends up hidden behind it.
        tabBarStyle: {
          backgroundColor: colors.navy3,
          borderTopWidth: isDark ? 1 : 0,
          marginHorizontal: 10,
          marginBottom: tabBarBottom,
          height: TAB_BAR_HEIGHT,
          paddingTop: 8,
          paddingBottom: 8,
          borderRadius: 34,
          borderWidth: isDark ? 1 : 0,
          borderColor: colors.navy4,
          ...Platform.select({
            ios: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
            default: { elevation: 8 },
          }),
        },
        tabBarItemStyle: { borderRadius: 26 },
        tabBarBackground: () => <GradientFill kind="surface" color={colors.navy3} radius={34} />,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.inkDim,
  }), [colors, isDark, tabBarBottom]);
  // Smoothness sweep 2026-10-26: Home and To-Pay are drawn by functions made once, so the
  // navigation library can skip them when nothing about them changed.
  const renderHome = React.useCallback(() => <HomeScreen username={username} />, [username]);
  const renderToPay = React.useCallback(() => <ToPayScreen initialOpenBillId={initialOpenBillId} />, [initialOpenBillId]);
  return (
    <View style={{ flex: 1 }}>
    <Tab.Navigator
      id={undefined}
      // B.14 fix: force the whole tab navigator to remount — and therefore
      // pick up initialRouteName fresh — every time a subscription reminder
      // hands us a new openBillId. Without this, tapping a reminder while
      // sitting on a different tab left the bottom tab bar stuck on
      // whatever tab was already showing.
      key={initialOpenBillId ? `open-bill-${initialOpenBillId}` : 'default'}
      initialRouteName={initialOpenBillId ? 'To-Pay' : undefined}
      // Version 2.1 (Cath, option A): swiping along the bottom tab bar always changes the
      // main tab, from any screen (handy on To-Pay, where swiping the page changes Bills /
      // Debts / Loans). Tapping the tabs works as before.
      tabBar={(props) => (
        <SwipeTabs
          follow={{ index: TAB_ORDER.indexOf(props.state.routes[props.state.index].name), count: TAB_ORDER.length }}
          onSwipe={(d) => {
            const next = TAB_ORDER[TAB_ORDER.indexOf(props.state.routes[props.state.index].name) + d];
            if (next) props.navigation.navigate(next);
          }}
        >
          <View collapsable={false}>
            <PreloadTabs navigation={props.navigation} />
            <BottomTabBar {...props} />
          </View>
        </SwipeTabs>
      )}
      screenListeners={screenListeners}
      // Every visited tab stays drawn; TabPage keeps the hidden ones just off screen and
      // fades them in and out.
      detachInactiveScreens={false}
      screenLayout={({ children, route, options, navigation }) => (
        <TabPage
          routeName={route.name}
          routeIndex={TAB_ORDER.indexOf(route.name)}
          route={route}
          options={options}
          navigation={navigation}
          showHeader={options.headerShown !== false}
        >
          {/* Version 2.1: swipe the page sideways to the next / previous tab. */}
          <SwipeTabs
            follow={{ index: TAB_ORDER.indexOf(route.name), count: TAB_ORDER.length }}
            onSwipe={(d) => {
              const next = TAB_ORDER[TAB_ORDER.indexOf(route.name) + d];
              if (next) navigation.navigate(next);
            }}
          >
            <View style={{ flex: 1 }} collapsable={false}>
              {children}
            </View>
          </SwipeTabs>
        </TabPage>
      )}
      screenOptions={screenOptions}
    >
      <Tab.Screen
        name="Home"
        options={{
          headerShown: false,
          tabBarButtonTestID: 'home-tab',
          tabBarIcon: ({ focused, color, size }) => <TabIcon focused={focused} color={color} size={size} on="home" off="home-outline" />,
        }}
      >
        {renderHome}
      </Tab.Screen>
      <Tab.Screen
        name="Transactions"
        component={TransactionsScreen}
        options={{
          tabBarIcon: ({ focused, color, size }) => <TabIcon focused={focused} color={color} size={size} on="list" off="list-outline" />,
        }}
      />
      <Tab.Screen
        name="To-Pay"
        options={{
          tabBarIcon: ({ focused, color, size }) => <TabIcon focused={focused} color={color} size={size} on="receipt" off="receipt-outline" />,
        }}
      >
        {renderToPay}
      </Tab.Screen>
      {/* Redesign: Plan replaces the old More tab (see PlanScreen.tsx). */}
      <Tab.Screen
        name="Plan"
        component={PlanScreen}
        options={{
          tabBarButtonTestID: 'plan-tab',
          tabBarIcon: ({ focused, color, size }) => <TabIcon focused={focused} color={color} size={size} on="clipboard" off="clipboard-outline" />,
        }}
      />
    </Tab.Navigator>
    <AddFab bottom={tabBarBottom + TAB_BAR_HEIGHT + 14} />
    <QuickAdd />
    {/* The one sheet that shows the bill, debt and loan forms (see BottomSheet). */}
    <SharedSheetHost name="pay-form" />
    <PaySwitchHost />
    </View>
  );
}