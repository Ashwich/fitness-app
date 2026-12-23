import { useEffect } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBar, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import AdBanner, { WithAdBanner } from '../components/ads/AdBanner';
import { createNavigationContainerRef, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AppLoader } from '../components/AppLoader';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { GymLinkedModal } from '../components/GymLinkedModal';
import UpdatePrompt from '../components/UpdatePrompt';
import RatePrompt from '../components/RatePrompt';
import BadgeCelebration from '../components/badges/BadgeCelebration';
import { remindersChanged, syncReminders } from '../services/notificationService';
import { syncHealthHistory } from '../services/healthHistory';
import { syncCardio } from '../services/cardioHistory';
import { syncWaterLive } from '../services/waterLive';
import { setupWorkoutNotifications } from '../services/workoutLiveService';
import { restoreCardio, setCardioOpener, takeCardioAction } from '../services/cardioLiveService';
import CardioScreen from '../screens/main/CardioScreen';
import FastingScreen from '../screens/main/FastingScreen';
import CardioHistoryScreen, { CardioDetailScreen } from '../screens/main/CardioHistoryScreen';
import BadgesScreen from '../screens/main/BadgesScreen';
import NotificationsScreen from '../screens/main/NotificationsScreen';
import TrainerPlanPopup from '../components/TrainerPlanPopup';
import WorkoutBuilderScreen from '../screens/main/WorkoutBuilderScreen';

const navigationRef = createNavigationContainerRef();
import { colors, FONT_FAMILY } from '../theme/opengym';

import HomepageScreen from '../screens/landing/HomepageScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import LinkPhoneScreen from '../screens/auth/LinkPhoneScreen';
import OnboardingScreen from '../screens/onboarding/OnboardingScreen';
import { SelectedDayProvider } from '../context/SelectedDayContext';
import GymSelectScreen from '../screens/user/GymSelectScreen';

import TodayScreen from '../screens/main/TodayScreen';
import TrainScreen from '../screens/main/TrainScreen';
import EatScreen from '../screens/main/EatScreen';
import ProfileScreen from '../screens/main/ProfileScreen';
import ActivityScreen from '../screens/main/ActivityScreen';
import HydrationScreen from '../screens/main/HydrationScreen';
import SettingsScreen from '../screens/main/SettingsScreen';
import SetupEditScreen from '../screens/main/SetupEditScreen';
import GymHomeScreen from '../screens/user/GymHomeScreen';
import NutritionDiaryScreen from '../screens/user/NutritionDiaryScreen';
import DietPlansScreen from '../screens/user/DietPlansScreen';
import CalorieGoalsScreen from '../screens/user/CalorieGoalsScreen';
import AttendanceScreen from '../screens/user/AttendanceScreen';
import PeriodTrackingScreen from '../screens/user/PeriodTrackingScreen';
import MyGymScreen from '../screens/main/MyGymScreen';
import CustomDietScreen from '../screens/user/CustomDietScreen';
import ProgramsScreen from '../screens/main/ProgramsScreen';
import VitalsScreen from '../screens/main/VitalsScreen';
import MetricScreen from '../screens/main/MetricScreen';
import WeightScreen from '../screens/main/WeightScreen';
import ConnectDevicesScreen from '../screens/main/ConnectDevicesScreen';

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.ink,
    background: colors.bg,
    card: colors.surface,
    text: colors.label,
    border: colors.border,
    notification: colors.red,
  },
};

const MAP_SCREEN = { gestureEnabled: false, fullScreenGestureEnabled: false };

const stackOptions = {
  headerShown: false,
  contentStyle: { backgroundColor: colors.bg },
};

const AuthStack = createNativeStackNavigator();
const RootStack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

const AuthNavigator = () => (
  <AuthStack.Navigator screenOptions={stackOptions}>
    <AuthStack.Screen name="Homepage" component={HomepageScreen} />
    <AuthStack.Screen name="Login" component={LoginScreen} />
  </AuthStack.Navigator>
);

const TAB_ICONS = { Today: 'home', Train: 'train', Eat: 'eat', Gym: 'gym', Profile: 'profile' };

/** The Gym tab only exists for members whose gym runs on Fitsera. */
const MainTabs = ({ navigation }) => {
  const { gymLinked } = useAuth();
  // Phones with on-screen nav buttons draw them over the app (edge-to-edge): size the
  // tab bar so icons and labels sit above them.
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  return (
    <>
      <Tabs.Navigator
        // Ad banner just above the tab bar, on every tab.
        tabBar={(props) => (
          <View>
            <AdBanner />
            <BottomTabBar {...props} />
          </View>
        )}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.label,
          tabBarInactiveTintColor: colors.label3,
          tabBarStyle: [styles.tabBar, { height: 58 + bottom, paddingBottom: bottom + 4 }],
          tabBarLabelStyle: styles.tabLabel,
          tabBarIcon: ({ color }) => <Icon name={TAB_ICONS[route.name]} size={22} color={color} />,
          sceneStyle: { backgroundColor: colors.bg },
        })}
      >
        <Tabs.Screen name="Today" component={TodayScreen} />
        <Tabs.Screen name="Train" component={TrainScreen} />
        <Tabs.Screen name="Eat" component={EatScreen} />
        {gymLinked ? <Tabs.Screen name="Gym" component={GymHomeScreen} /> : null}
        <Tabs.Screen name="Profile" component={ProfileScreen} />
      </Tabs.Navigator>
      <GymLinkedModal onOpenGym={() => navigation.navigate('MainTabs', { screen: 'Gym' })} />
      {/* "Badge unlocked" moment, from anywhere in the app. */}
      <BadgeCelebration onOpenBadges={() => navigation.navigate('Badges')} />
      {/* "New plan from your trainer", the first time the app opens after it's sent. */}
      <TrainerPlanPopup navigation={navigation} />
      {/* "Enjoying Fitsera?" store rating, now and then. */}
      <RatePrompt />
    </>
  );
};

const AuthenticatedNavigator = () => {
  const { needsGymChoice, needsPhoneLink, needsOnboarding } = useAuth();
  const inApp = !needsPhoneLink && !needsGymChoice && !needsOnboarding;

  // Make sure water / meal / workout reminders are scheduled (asks for permission once).
  useEffect(() => {
    if (inApp) {
      syncReminders({ prompt: true }).then(() => setupWorkoutNotifications());
      // A walk / run that was going when the app closed keeps going.
      setCardioOpener(() => {
        if (navigationRef.isReady()) navigationRef.navigate('Cardio');
      });
      restoreCardio().catch(() => {});
    }
  }, [inApp]);

  // Re-plan reminders whenever the app comes back: drops ones for meals already logged
  // (e.g. on another device) and keeps the next few days scheduled.
  useEffect(() => {
    if (!inApp) return undefined;
    // Save wearable history to the account (throttled inside to every few hours).
    syncHealthHistory().catch(() => {});
    syncCardio().catch(() => {});
    // Water logged from the reminder buttons, and the drink sizes / reminder times for them.
    syncWaterLive();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        remindersChanged();
        syncHealthHistory().catch(() => {});
        syncCardio().catch(() => {});
        syncWaterLive();
        // Pause / Resume / Finish pressed on the walk / run notification.
        takeCardioAction().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [inApp]);

  if (needsPhoneLink) {
    return (
      <RootStack.Navigator screenOptions={stackOptions}>
        <RootStack.Screen name="LinkPhone" component={LinkPhoneScreen} />
      </RootStack.Navigator>
    );
  }
  if (needsGymChoice) {
    return (
      <RootStack.Navigator screenOptions={stackOptions}>
        <RootStack.Screen name="GymSelect" component={GymSelectScreen} />
      </RootStack.Navigator>
    );
  }
  if (needsOnboarding) {
    return (
      <RootStack.Navigator screenOptions={stackOptions}>
        <RootStack.Screen name="Onboarding" component={OnboardingScreen} />
      </RootStack.Navigator>
    );
  }

  return (
    <SelectedDayProvider>
    <RootStack.Navigator
      screenOptions={stackOptions}
      // Every other screen gets the ad banner at the bottom (the tabs have their own).
      screenLayout={({ route, children }) =>
        route.name === 'MainTabs' ? children : <WithAdBanner>{children}</WithAdBanner>
      }
    >
      <RootStack.Screen name="MainTabs" component={MainTabs} />
      <RootStack.Screen name="Activity" component={ActivityScreen} />
      {/* Map screens: no swipe-back, so a sideways drag pans the map instead of leaving the
          screen (iOS 26 lets the back swipe start anywhere). The back button still works. */}
      <RootStack.Screen name="Cardio" component={CardioScreen} options={MAP_SCREEN} />
      <RootStack.Screen name="CardioHistory" component={CardioHistoryScreen} />
      <RootStack.Screen name="CardioDetail" component={CardioDetailScreen} options={MAP_SCREEN} />
      <RootStack.Screen name="Badges" component={BadgesScreen} />
      <RootStack.Screen name="Notifications" component={NotificationsScreen} />
      <RootStack.Screen name="Fasting" component={FastingScreen} />
      <RootStack.Screen name="WorkoutBuilder" component={WorkoutBuilderScreen} />
      <RootStack.Screen name="Vitals" component={VitalsScreen} />
      <RootStack.Screen name="Metric" component={MetricScreen} />
      <RootStack.Screen name="Weight" component={WeightScreen} />
      <RootStack.Screen name="ConnectDevices" component={ConnectDevicesScreen} />
      <RootStack.Screen name="Hydration" component={HydrationScreen} options={{ presentation: 'modal' }} />
      <RootStack.Screen name="Settings" component={SettingsScreen} />
      <RootStack.Screen name="PersonalDetails" component={SetupEditScreen} initialParams={{ kind: 'about' }} />
      <RootStack.Screen name="BodyEdit" component={SetupEditScreen} initialParams={{ kind: 'body' }} />
      <RootStack.Screen name="PlanEdit" component={SetupEditScreen} initialParams={{ kind: 'plan' }} />
      <RootStack.Screen name="CalorieGoalsScreen" component={CalorieGoalsScreen} />
      <RootStack.Screen name="NutritionDiaryScreen" component={NutritionDiaryScreen} />
      <RootStack.Screen name="DietPlans" component={DietPlansScreen} />
      <RootStack.Screen name="CustomDiet" component={CustomDietScreen} />
      <RootStack.Screen name="Programs" component={ProgramsScreen} />
      <RootStack.Screen name="AttendanceScreen" component={AttendanceScreen} />
      <RootStack.Screen name="PeriodTrackingScreen" component={PeriodTrackingScreen} />
      <RootStack.Screen name="MyGym" component={MyGymScreen} />
      <RootStack.Screen name="PhoneNumber" component={LinkPhoneScreen} initialParams={{ fromSettings: true }} />
    </RootStack.Navigator>
    </SelectedDayProvider>
  );
};

export const AppNavigator = () => {
  const { token, initializing } = useAuth();
  if (initializing) return <AppLoader />;
  return (
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      {token ? <AuthenticatedNavigator /> : <AuthNavigator />}
      <UpdatePrompt />
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
    elevation: 0,
    shadowOpacity: 0,
  },
  tabLabel: { fontFamily: FONT_FAMILY, fontSize: 11, fontWeight: '600', marginTop: 2 },
});

export default AppNavigator;
