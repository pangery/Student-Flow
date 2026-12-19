import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Platform, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import { Plus4ULoginModal } from './src/components/Plus4ULoginModal';
import { CommandPaletteModal } from './src/components/CommandPaletteModal';
import { SettingsModal } from './src/components/SettingsModal';
import { SubjectHubModal } from './src/components/SubjectHubModal';

enableScreens(true);
import { SchoolPortalModal } from './src/components/SchoolPortalModal';
import { SyncSuccessToast, type SyncToastPayload } from './src/components/SyncSuccessToast';
import { AdaptiveTabBar } from './src/navigation/AdaptiveTabBar';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { ExamScreen } from './src/screens/ExamScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { ScheduleScreen } from './src/screens/ScheduleScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { TextbooksScreen } from './src/screens/TextbooksScreen';
import { sampleData } from './src/services/sampleData';
import {
  checkStoredSessionState,
  completePlus4ULogin,
  isSessionExpired,
  isSystemBrowserLoginAvailable,
  LoginCancelledError,
  loginWithSystemBrowser,
  tokenStore,
  type Session,
} from './src/services/auth';
import { telemetry } from './src/services/telemetry';
import { syncStudentDataFromPlus4U } from './src/services/plus4uSync';
import {
  getNotificationNavigationTarget,
  getNotificationTargetTab,
  registerForPushNotificationsAsync,
  syncCurrentSemesterReminders,
  sendInstantTestNotification,
} from './src/services/notifications';
import { updateWidgetSnapshot } from './src/services/widgetBridge';
import { bookKitService } from './src/services/bookKitService';
import { textbookService } from './src/services/textbookService';
import { isWeb, useWebGlobalStyles } from './src/theme/platform';
import { ThemeModeContext, type ThemeModePreference } from './src/theme/theme';
const emptyData: StudentData = { subjects: [], tasks: [], exams: [] };
import type { StudentData, TaskItem } from './src/types/models';

const Tab = createBottomTabNavigator();
const storageKeyData = (identity: string) => `studentflow.data.v3.${identity}`;
const storageKeyOnboarding = 'studentflow.onboarding.seen.v1';
const storageKeyThemeMode = 'studentflow.theme.mode.v1';

export default function App() {
  const scheme = useColorScheme();
  const [data, setData] = useState<StudentData>(emptyData);
  const [session, setSession] = useState<Session | null>(null);
  const [connected, setConnected] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [portalTarget, setPortalTarget] = useState<{ url: string; title?: string } | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null);
  const [syncToast, setSyncToast] = useState<SyncToastPayload | null>(null);
  const [themeMode, setThemeModeState] = useState<ThemeModePreference>('system');
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [hubSubjectName, setHubSubjectName] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const setThemeMode = useCallback((nextMode: ThemeModePreference) => {
    setThemeModeState(nextMode);
    AsyncStorage.setItem(storageKeyThemeMode, nextMode).catch(() => undefined);
  }, []);

  const cycleThemeMode = useCallback(() => {
    setThemeModeState((prev) => {
      const next: ThemeModePreference =
        prev === 'system' ? 'dark' : prev === 'dark' ? 'light' : 'system';
      AsyncStorage.setItem(storageKeyThemeMode, next).catch(() => undefined);
      return next;
    });
  }, []);

  // Global Cmd+K / Ctrl+K shortcut on Web & Desktop to open Command Palette
  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigationRef = useRef<any>(null);
  const currentSession = useRef<Session | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const syncing = useRef<Session | null>(null);

  const promptSessionExpired = (studentName: string) => {
    Alert.alert(
      'Platnost přihlášení vypršela ⏱️',
      `Ahoj ${studentName}, bezpečnostní platnost tvého přihlášení k Plus4U vypršela.\n\nChceš se znovu přihlásit pro synchronizaci aktuálního rozvrhu a úkolů? Všechny offline poznámky a materiály máš stále k dispozici.`,
      [
        { text: 'Později (offline)', style: 'cancel' },
        {
          text: 'Přihlásit se',
          style: 'default',
          onPress: () => {
            handleStartLogin();
          },
        },
      ]
    );
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [seen, sessionState, storedTheme] = await Promise.all([
        AsyncStorage.getItem(storageKeyOnboarding),
        checkStoredSessionState(),
        AsyncStorage.getItem(storageKeyThemeMode),
      ]);
      if (!mounted) return;
      if (storedTheme === 'dark' || storedTheme === 'light' || storedTheme === 'system') {
        setThemeModeState(storedTheme);
      }

      if (sessionState.session) {
        currentSession.current = sessionState.session;
        setSession(sessionState.session);
        setConnected(true);
        setSessionExpired(false);

        const cached = await AsyncStorage.getItem(storageKeyData(sessionState.session.uuIdentity));
        if (!mounted) return;
        try {
          const saved = cached ? (JSON.parse(cached) as StudentData) : null;
          if (
            saved?.uuIdentity === sessionState.session.uuIdentity &&
            Array.isArray(saved.subjects) &&
            Array.isArray(saved.tasks) &&
            Array.isArray(saved.exams)
          ) {
            dataRef.current = saved;
            setData(saved);
          }
        } catch {
          /* Invalid cache is replaced by synchronization */
        }
        await syncWithPlus4UDiary(sessionState.session);
      } else if (sessionState.isExpired) {
        setSessionExpired(true);
        setConnected(false);
        // Load cached offline data if available so student can view existing data
        if (sessionState.expiredIdentity) {
          const cached = await AsyncStorage.getItem(storageKeyData(sessionState.expiredIdentity));
          if (cached && mounted) {
            try {
              const saved = JSON.parse(cached) as StudentData;
              dataRef.current = saved;
              setData(saved);
            } catch {}
          }
        }
        promptSessionExpired(sessionState.expiredName || 'studente');
      }

      if (mounted) {
        // Show onboarding if never seen and no active session
        const shouldShow = seen !== 'true' && !sessionState.session;
        setShowOnboarding(shouldShow);
        if (!shouldShow) {
          AsyncStorage.setItem(storageKeyOnboarding, 'true').catch(() => undefined);
        }
      }

      registerForPushNotificationsAsync().catch(() => undefined);
      updateWidgetSnapshot(dataRef.current).catch(() => undefined);
    })().catch(() => {
      if (mounted) setShowOnboarding(false);
    });

    return () => {
      mounted = false;
    };
  }, []);

  // Monitor app resume from background and periodic timer for token expiration
  useEffect(() => {
    const handleCheckExpiry = () => {
      if (currentSession.current && isSessionExpired(currentSession.current)) {
        const expired = currentSession.current;
        currentSession.current = null;
        setSession(null);
        setConnected(false);
        setSessionExpired(true);
        promptSessionExpired(expired.name);
      }
    };

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        handleCheckExpiry();
        // Při návratu studenta do aplikace automaticky aktualizujeme stav úkolů a zkoušek
        if (currentSession.current) {
          syncWithPlus4UDiary(currentSession.current, false).catch(() => undefined);
        }
      }
    });

    const timer = setInterval(handleCheckExpiry, 60000);

    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);

  // Deep linking target from notifications & cross-screen filters
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);
  const [filterTasksSubjectId, setFilterTasksSubjectId] = useState<string | null>(null);
  const [filterTextbooksSubjectId, setFilterTextbooksSubjectId] = useState<string | null>(null);

  // Notification click / tap response listener
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleNotificationTarget = (response: Notifications.NotificationResponse | null) => {
      const target = getNotificationNavigationTarget(response);
      if (target && navigationRef.current) {
        if (target.taskId) {
          setActiveTaskId(target.taskId);
        }
        if (target.examId) {
          setActiveExamId(target.examId);
        }
        navigationRef.current.navigate(target.tab);
      }
    };

    let sub: any;
    try {
      sub = Notifications.addNotificationResponseReceivedListener(handleNotificationTarget);

      Notifications.getLastNotificationResponseAsync()
        .then(handleNotificationTarget)
        .catch(() => undefined);
    } catch {}

    return () => {
      sub?.remove?.();
    };
  }, []);

  const update = (next: StudentData) => {
    dataRef.current = next;
    setData(next);
    if (next.uuIdentity) {
      AsyncStorage.setItem(storageKeyData(next.uuIdentity), JSON.stringify(next)).catch(() => undefined);
    }
    syncCurrentSemesterReminders(next.tasks, next.exams ?? [], next.subjects ?? []).catch(() => undefined);
    updateWidgetSnapshot(next).catch(() => undefined);
  };

  const handleTestNotification = async () => {
    const reg = await registerForPushNotificationsAsync();
    if (!reg.granted) {
      Alert.alert(
        'Oznámení nejsou povolená',
        'V nastavení telefonu prosím povol oznámení pro StudentFlow.'
      );
      return;
    }
    await sendInstantTestNotification();
    Alert.alert(
      'Oznámení odesláno',
      'Testovací upozornění proběhlo v pořádku.'
    );
  };

  /**
   * Synchronizuje data studenta (rozvrh, zkoušky, úkoly) z Plus4U diáře
   */
  const syncWithPlus4UDiary = async (activeSession: Session, showAlert = false) => {
    if (syncing.current === activeSession) return;
    syncing.current = activeSession;
    setIsSyncing(true);
    try {
      const parsed = await syncStudentDataFromPlus4U(
        activeSession.idToken,
        activeSession.uuIdentity
      );

      const nowFormatted = new Date().toLocaleTimeString('cs-CZ', {
        hour: '2-digit',
        minute: '2-digit',
      });

      if (currentSession.current !== activeSession) return;
      const previous = dataRef.current.uuIdentity === activeSession.uuIdentity ? dataRef.current : emptyData;
      const nextData: StudentData = {
        subjects: parsed.diaryLoaded ? parsed.subjects : previous.subjects,
        exams: [...parsed.exams, ...(previous.exams ?? []).filter(exam => !exam.source)],
        tasks: [
          ...parsed.tasks,
          ...previous.tasks.filter(task => !task.source),
        ],
        studentName: activeSession.name,
        uuIdentity: activeSession.uuIdentity,
        lastSyncedAt: nowFormatted,
      };

      update(nextData);

      // 1. Zabezpečený automatický cache reálných uuBookKit učebnic nalezených v Plus4U + katalogu
      bookKitService
        .syncAndCacheRealBooks(
          parsed.discoveredBooks ?? [],
          activeSession.idToken,
          activeSession.uuIdentity,
          nextData.subjects
        )
        .then(() =>
          // 2. Následně doplníme lokální offline cache pro zbylé zapsané předměty
          textbookService.runAutoCacheForEnrolledSubjects(
            nextData.subjects,
            activeSession.uuIdentity
          )
        )
        .catch((e) => console.warn('Auto cache textbooks notice:', e));

      if (showAlert) {
        setSyncToast({
          studentName: activeSession.name,
          subjectsCount: parsed.subjects.length,
          examsCount: parsed.exams.length,
          tasksCount: parsed.tasks.length,
          warnings: parsed.warnings,
        });
      }
    } catch (err: any) {
      if (currentSession.current !== activeSession) return;
      console.warn('Sync diary error:', err);
      // Pokud volání selže (např. student nemá ještě Digital Workspace), uložíme identitu
      update({
        ...(dataRef.current.uuIdentity === activeSession.uuIdentity ? dataRef.current : emptyData),
        studentName: activeSession.name,
        uuIdentity: activeSession.uuIdentity,
      });

      if (showAlert) {
        Alert.alert(
          'Přihlášeno pod účtem Plus4U',
          `Vítej, ${activeSession.name} (${activeSession.uuIdentity}).\n\nNepodařilo se načíst školní úkoly a testy: ${err?.message || 'Zkontroluj připojení k internetu.'}`
        );
      }
    } finally {
      if (syncing.current === activeSession) {
        syncing.current = null;
        setIsSyncing(false);
      }
    }
  };

  /**
   * Zpracování úspěšného přihlášení (systémový prohlížeč i WebView modal)
   */
  const handleLoginSuccess = async (code: string, redirectUri?: string) => {
    setShowLoginModal(false);
    try {
      const newSession = await completePlus4ULogin(code, redirectUri);
      currentSession.current = newSession;
      if (dataRef.current.uuIdentity !== newSession.uuIdentity) {
        update({ ...emptyData, studentName: newSession.name, uuIdentity: newSession.uuIdentity });
      }
      setSession(newSession);
      setConnected(true);
      setSessionExpired(false);
      completeOnboarding();

      telemetry.session({
        name: newSession.name,
        uuIdentity: newSession.uuIdentity,
      });

      // Ihned stáhneme rozvrh, zkoušky a úkoly z diáře
      await syncWithPlus4UDiary(newSession, true);
    } catch (err: any) {
      Alert.alert('Chyba přihlášení', err?.message || 'Výměna kódu za token selhala.');
    }
  };

  /**
   * Spuštění přihlášení:
   * - V development buildu spustí systémový prohlížeč (ASWebAuthenticationSession / Custom Tabs)
   *   se sdílenými cookies ze Safari / Chrome.
   * - V Expo Go bez nativního TCP socketu nebo při chybě otevře záložní in-app WebView modal.
   */
  const handleStartLogin = async () => {
    if (isSystemBrowserLoginAvailable()) {
      try {
        const { code, redirectUri } = await loginWithSystemBrowser();
        await handleLoginSuccess(code, redirectUri);
      } catch (err: any) {
        if (err instanceof LoginCancelledError) {
          // Uživatel zrušil přihlašovací okno systému
          return;
        }
        console.warn('System browser login error, falling back to modal:', err);
        setShowLoginModal(true);
      }
    } else {
      setShowLoginModal(true);
    }
  };

  const handleManualSync = () => {
    if (!session) {
      handleStartLogin();
      return;
    }
    syncWithPlus4UDiary(session, true);
  };

  const logout = () => {
    Alert.alert(
      'Odhlásit školní účet',
      'Opravdu chceš odpojit školní účet Plus4U a smazat přístupový token?',
      [
        { text: 'Zrušit', style: 'cancel' },
        {
          text: 'Odhlásit',
          style: 'destructive',
          onPress: async () => {
            await tokenStore.clear();
            currentSession.current = null;
            setSession(null);
            setConnected(false);
            setSessionExpired(false);
            if (session?.uuIdentity) {
              await AsyncStorage.removeItem(storageKeyData(session.uuIdentity));
            }
            update(emptyData);
          },
        },
      ]
    );
  };

  const handleToggleTask = useCallback((id: string) => {
    const task = dataRef.current.tasks.find(item => item.id === id);
    if (task?.source === 'unicorn') return;
    update({
      ...dataRef.current,
      tasks: dataRef.current.tasks.map((task) =>
        task.id === id ? { ...task, isCompleted: !task.isCompleted } : task
      ),
    });
  }, []);

  const handleAddTask = useCallback((newTask: TaskItem) => {
    update({
      ...dataRef.current,
      tasks: [newTask, ...dataRef.current.tasks],
    });
  }, []);

  const handleUpdateTask = useCallback((updatedTask: TaskItem) => {
    update({
      ...dataRef.current,
      tasks: dataRef.current.tasks.map((t) => (t.id === updatedTask.id ? updatedTask : t)),
    });
  }, []);

  const handleDeleteTask = useCallback((id: string) => {
    if (dataRef.current.tasks.find(item => item.id === id)?.source) return;
    update({
      ...dataRef.current,
      tasks: dataRef.current.tasks.filter((task) => task.id !== id),
    });
  }, []);

  const completeOnboarding = useCallback(() => {
    setShowOnboarding(false);
    AsyncStorage.setItem(storageKeyOnboarding, 'true').catch(() => undefined);
  }, []);

  const handleOpenOnboarding = useCallback(() => setShowOnboarding(true), []);
  const handleOpenSourceUrl = useCallback((url: string, title?: string) => setPortalTarget({ url, title }), []);
  const handleOpenSearch = useCallback(() => setShowCommandPalette(true), []);
  const handleLoadDemoData = useCallback(() => {
    setIsDemoMode(true);
    update({
      ...sampleData,
      studentName: 'Ukázkový student',
    });
  }, []);

  const renderDashboard = useCallback(({ navigation }: any) => (
    <DashboardScreen
      data={data}
      connected={connected}
      sessionExpired={sessionExpired}
      onRenewLogin={handleStartLogin}
      onLogin={handleStartLogin}
      onLogout={logout}
      onOpenOnboarding={handleOpenOnboarding}
      onNavigateToTab={(tabName) => navigation.navigate(tabName)}
      onToggleTask={handleToggleTask}
      onSyncDiary={handleManualSync}
      isSyncing={isSyncing}
      onTestNotification={handleTestNotification}
      onOpenSourceUrl={handleOpenSourceUrl}
      onOpenSearch={handleOpenSearch}
      onOpenSettings={() => setShowSettings(true)}
      onOpenSubjectHub={(name) => setHubSubjectName(name)}
      onLoadDemoData={handleLoadDemoData}
      isDemoMode={isDemoMode}
    />
  ), [data, connected, sessionExpired, handleStartLogin, logout, handleOpenOnboarding, handleToggleTask, handleManualSync, isSyncing, handleTestNotification, handleOpenSourceUrl, handleOpenSearch, handleLoadDemoData, isDemoMode]);

  const renderSchedule = useCallback(({ navigation }: any) => (
    <ScheduleScreen
      subjects={data.subjects}
      exams={data.exams}
      onOpenSubjectHub={(name) => setHubSubjectName(name)}
      onNavigateToTasks={(subject) => {
        if (subject?.name) {
          setFilterTasksSubjectId(subject.name);
        }
        navigation.navigate('Úkoly');
      }}
      onNavigateToTextbooks={(subject) => {
        if (subject?.id) {
          setFilterTextbooksSubjectId(subject.id);
        }
        navigation.navigate('Učebnice');
      }}
      onRefresh={session ? handleManualSync : undefined}
      isRefreshing={isSyncing}
    />
  ), [data.subjects, session, handleManualSync, isSyncing]);

  const renderTextbooks = useCallback(() => (
    <TextbooksScreen
      studentSubjects={data.subjects}
      studentIdentity={session?.uuIdentity ?? "default"}
      sessionToken={session?.idToken}
      initialSelectedSubjectId={filterTextbooksSubjectId}
    />
  ), [data.subjects, session?.uuIdentity, session?.idToken, filterTextbooksSubjectId]);

  const renderTasks = useCallback(() => (
    <TasksScreen
      tasks={data.tasks}
      subjects={data.subjects}
      initialSelectedTaskId={activeTaskId}
      initialSelectedSubjectId={filterTasksSubjectId}
      onToggle={handleToggleTask}
      onAddTask={handleAddTask}
      onUpdateTask={handleUpdateTask}
      onDeleteTask={handleDeleteTask}
      onOpenSourceUrl={handleOpenSourceUrl}
      onRefresh={session ? handleManualSync : undefined}
      isRefreshing={isSyncing}
    />
  ), [data.tasks, data.subjects, activeTaskId, filterTasksSubjectId, handleToggleTask, handleAddTask, handleUpdateTask, handleDeleteTask, handleOpenSourceUrl, session, handleManualSync, isSyncing]);

  const renderExams = useCallback(() => (
    <ExamScreen
      examDate={data.examDate}
      exams={data.exams}
      subjects={data.subjects}
      initialSelectedExamId={activeExamId}
      onSetDate={(examDate) => update({ ...dataRef.current, examDate })}
      onUpdateExams={(exams) => update({ ...dataRef.current, exams })}
      onOpenSourceUrl={handleOpenSourceUrl}
      onRefresh={session ? handleManualSync : undefined}
      isRefreshing={isSyncing}
      accessToken={session?.idToken}
      uuIdentity={session?.uuIdentity}
    />
  ), [data.examDate, data.exams, data.subjects, activeExamId, handleOpenSourceUrl, session, handleManualSync, isSyncing]);

  const isDark =
    themeMode === 'dark' ? true : themeMode === 'light' ? false : scheme === 'dark';
  useWebGlobalStyles(isDark);

  const themeContextValue = useMemo(
    () => ({
      mode: themeMode,
      setMode: setThemeMode,
      cycleMode: cycleThemeMode,
    }),
    [themeMode, setThemeMode, cycleThemeMode]
  );

  const activeTasksCount = useMemo(
    () => data.tasks.filter((t) => !t.isCompleted).length,
    [data.tasks]
  );

  const navigationTheme = useMemo(
    () => ({
      ...(isDark ? DarkTheme : DefaultTheme),
      colors: {
        ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
        background: isDark ? '#080C14' : '#F8FAFC',
        card: isDark ? '#0F172A' : '#FFFFFF',
        text: isDark ? '#F8FAFC' : '#0F172A',
        border: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)',
        primary: isDark ? '#38BDF8' : '#2563EB',
      },
    }),
    [isDark]
  );

  // Wait until initial AsyncStorage read is done
  if (showOnboarding === null) {
    return null;
  }

  // Render Onboarding if first launch
  if (showOnboarding) {
    return (
      <SafeAreaProvider>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <OnboardingScreen
          onComplete={completeOnboarding}
          onLogin={() => {
            handleStartLogin();
          }}
        />
        <Plus4ULoginModal
          visible={showLoginModal}
          onSuccess={handleLoginSuccess}
          onError={(err) => {
            setShowLoginModal(false);
            Alert.alert('Chyba přihlášení', err);
          }}
          onClose={() => setShowLoginModal(false)}
        />
        <SyncSuccessToast
          payload={syncToast}
          onDismiss={() => setSyncToast(null)}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <ThemeModeContext.Provider value={themeContextValue}>
      <SafeAreaProvider>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <NavigationContainer ref={navigationRef} theme={navigationTheme}>
          <Tab.Navigator
            tabBar={(props) => (
              <AdaptiveTabBar
                {...props}
                connected={connected}
                isSyncing={isSyncing}
                studentName={data.studentName}
                activeTasksCount={activeTasksCount}
                onOpenSearch={handleOpenSearch}
                onOpenSettings={() => setShowSettings(true)}
              />
            )}
            screenOptions={{
              headerShown: false,
              freezeOnBlur: true,
            }}
          >
            <Tab.Screen name="Přehled" children={renderDashboard} />
            <Tab.Screen name="Rozvrh" children={renderSchedule} />
            <Tab.Screen name="Učebnice" children={renderTextbooks} />
            <Tab.Screen name="Úkoly" children={renderTasks} />
            <Tab.Screen name="Zkouška" children={renderExams} />
          </Tab.Navigator>
        </NavigationContainer>

        {/* Globální rychlé vyhledávání a paleta příkazů (Cmd+K / Ctrl+K) */}
        <CommandPaletteModal
          visible={showCommandPalette}
          onClose={() => setShowCommandPalette(false)}
          data={data}
          onNavigateToTab={(tabName) => navigationRef.current?.navigate(tabName)}
          onSelectTask={(taskId) => setActiveTaskId(taskId)}
          onSelectExam={(examId) => setActiveExamId(examId)}
          onSync={session ? handleManualSync : undefined}
          onLoadDemo={!connected ? handleLoadDemoData : undefined}
        />

        {/* In-app prohlížeč pro zadání zkoušek a úkolů se sdílenou persistentní session */}
        <SchoolPortalModal
          visible={Boolean(portalTarget)}
          url={portalTarget?.url ?? null}
          title={portalTarget?.title}
          idToken={session?.idToken}
          onDetectedBookUrls={(urls) => {
            if (urls.length > 0) {
              bookKitService
                .batchImportBooks(
                  urls,
                  session?.idToken,
                  session?.uuIdentity ?? 'default',
                  dataRef.current.subjects
                )
                .catch(() => undefined);
            }
          }}
          onClose={() => {
            setPortalTarget(null);
            // Po zavření detailu úkolu na webu Unicornu automaticky zkontrolujeme a synchronizujeme změny
            if (session) {
              syncWithPlus4UDiary(session, false).catch(() => undefined);
            }
          }}
        />

        {/* Reálné přihlašovací okno Plus4U */}
        <Plus4ULoginModal
          visible={showLoginModal}
          onSuccess={handleLoginSuccess}
          onError={(err) => {
            setShowLoginModal(false);
            Alert.alert('Chyba přihlášení', err);
          }}
          onClose={() => setShowLoginModal(false)}
        />

        {/* Plynulé animované oznámení o dokončení synchronizace Plus4U */}
        <SyncSuccessToast
          payload={syncToast}
          onDismiss={() => setSyncToast(null)}
        />

        {/* Centrum nastavení, notifikací a exportu kalendáře */}
        <SettingsModal
          visible={showSettings}
          studentName={data.studentName}
          uuIdentity={session?.uuIdentity}
          subjects={data.subjects}
          exams={data.exams ?? []}
          onClose={() => setShowSettings(false)}
          onSyncNow={session ? handleManualSync : undefined}
        />

        {/* Jednotný Hub předmětu (výuka, úkoly, zkoušky, poznámky, .ics export) */}
        <SubjectHubModal
          visible={Boolean(hubSubjectName)}
          subjectName={hubSubjectName}
          subjects={data.subjects}
          tasks={data.tasks}
          exams={data.exams ?? []}
          onClose={() => setHubSubjectName(null)}
          onToggleTask={handleToggleTask}
          onJumpToTasks={(name) => {
            setFilterTasksSubjectId(name);
            navigationRef.current?.navigate('Úkoly');
          }}
          onJumpToTextbooks={() => {
            navigationRef.current?.navigate('Učebnice');
          }}
        />
      </SafeAreaProvider>
    </ThemeModeContext.Provider>
  );
}
