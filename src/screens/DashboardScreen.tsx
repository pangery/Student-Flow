import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { cleanSubjectName, deadlineLabel, isPureTask, isRealExamOrTest } from '../services/schoolDisplay';
import {
  filterCurrentSemesterExams,
  filterCurrentSemesterTasks,
  getSemesterForDate,
} from '../services/semester';
import { Screen } from '../components/Screen';
import { textbookService } from '../services/textbookService';
import { isIOS, useResponsiveLayout } from '../theme/platform';
import { getSubjectThemes, radius, spacing, useAppTheme, useThemeMode } from '../theme/theme';
import type { StudentData } from '../types/models';

type Props = {
  data: StudentData;
  connected: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onOpenOnboarding?: () => void;
  onNavigateToTab?: (tabName: string) => void;
  onToggleTask?: (id: string) => void;
  onSyncDiary?: () => void;
  isSyncing?: boolean;
  onTestNotification?: () => void;
  onOpenSourceUrl?: (url: string, title?: string) => void;
  sessionExpired?: boolean;
  onRenewLogin?: () => void;
  onOpenSearch?: () => void;
  onOpenSettings?: () => void;
  onOpenSubjectHub?: (subjectName: string) => void;
  onLoadDemoData?: () => void;
  isDemoMode?: boolean;
};

export function DashboardScreen({
  data,
  connected,
  onLogin,
  onLogout,
  onOpenOnboarding,
  onNavigateToTab,
  onToggleTask,
  onSyncDiary,
  isSyncing,
  onTestNotification,
  onOpenSourceUrl,
  sessionExpired,
  onRenewLogin,
  onOpenSearch,
  onOpenSettings,
  onOpenSubjectHub,
  onLoadDemoData,
  isDemoMode,
}: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { mode: themeMode, cycleMode } = useThemeMode();
  const dynamicThemes = useMemo(() => getSubjectThemes(isDark), [isDark]);

  // Live clock ticking every 60 seconds so ongoing class progress & countdown stay fresh
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Přehled pokroku po jednotlivých předmětech pro Hub předmětů
  const subjectProgressList = useMemo(() => {
    const map = new Map<string, { name: string; total: number; done: number }>();
    for (const sub of data.subjects) {
      const name = cleanSubjectName(sub.name);
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { name, total: 0, done: 0 });
    }
    for (const t of data.tasks.filter(isPureTask)) {
      const name = cleanSubjectName(t.subjectName || 'Ostatní');
      const key = name.toLowerCase();
      const entry = map.get(key) ?? { name, total: 0, done: 0 };
      entry.total += 1;
      if (t.isCompleted) entry.done += 1;
      map.set(key, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => (b.total - b.done) - (a.total - a.done) || b.total - a.total || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [data.subjects, data.tasks]);

  const currentSemester = useMemo(() => getSemesterForDate(), []);
  const semesterTasks = useMemo(
    () => filterCurrentSemesterTasks(data.tasks, currentSemester),
    [data.tasks, currentSemester]
  );
  const activeTasks = useMemo(
    () => semesterTasks.filter((task) => !task.isCompleted),
    [semesterTasks]
  );
  const nextTask = useMemo(
    () => [...activeTasks].sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))[0],
    [activeTasks]
  );

  const upcomingExams = useMemo(() => {
    return filterCurrentSemesterExams((data.exams ?? []).filter(isRealExamOrTest), currentSemester)
      .filter((e) => !e.isCompleted)
      .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  }, [data.exams, currentSemester]);

  const nextExam = upcomingExams[0];
  const nextExamDays = useMemo(() => {
    if (!nextExam?.date) return undefined;
    const examTime = new Date(nextExam.date).setHours(0, 0, 0, 0);
    const todayTime = new Date(now).setHours(0, 0, 0, 0);
    return Math.ceil((examTime - todayTime) / 86400000);
  }, [nextExam, now]);

  const today = useMemo(() => now.getDay() + 1, [now]);
  const currentMinutes = useMemo(() => now.getHours() * 60 + now.getMinutes(), [now]);
  const currentHour = useMemo(() => now.getHours(), [now]);

  const [cachedBooksCount, setCachedBooksCount] = useState<number>(0);

  useEffect(() => {
    textbookService.getCachedMeta(data.uuIdentity || 'default').then((meta) => {
      setCachedBooksCount(Object.keys(meta).length);
    }).catch(() => undefined);
  }, [data.uuIdentity, data.subjects]);

  const { todaySubjects, ongoingSubject, todayFormatted } = useMemo(() => {
    const todaySubs = data.subjects
      .filter((subject) => subject.weekday === today && (!subject.date || new Date(subject.date).toDateString() === now.toDateString()))
      .sort((a, b) => a.startMinutes - b.startMinutes);

    const ongoing = todaySubs.find(
      (s) => currentMinutes >= s.startMinutes && currentMinutes <= s.endMinutes
    );

    const formatted = now.toLocaleDateString('cs-CZ', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });

    return { todaySubjects: todaySubs, ongoingSubject: ongoing, todayFormatted: formatted };
  }, [data.subjects, today, now, currentMinutes]);

  const greeting =
    currentHour >= 5 && currentHour < 12
      ? 'Dobré ráno'
      : currentHour >= 12 && currentHour < 18
      ? 'Krásné odpoledne'
      : currentHour >= 18 && currentHour < 22
      ? 'Příjemný večer'
      : 'Dobrou noc';

  const displayName = data.studentName || 'Student';
  const displayInitials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const { isTwoColumn: isDesktop } = useResponsiveLayout();
  const hasAnyData =
    data.subjects.length > 0 || data.tasks.length > 0 || (data.exams?.length ?? 0) > 0;

  return (
    <Screen onRefresh={connected ? onSyncDiary : undefined} refreshing={Boolean(isSyncing)}>
      <View style={isDesktop ? styles.desktopTwoColContainer : undefined}>
        {/* Levý sloupec (Hero + Dnešní výuka) */}
        <View style={isDesktop ? styles.desktopLeftCol : undefined}>
          {/* Karta studenta a dnešní přehled */}
      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            shadowColor: theme.cardShadow,
            shadowOpacity: theme.cardShadowOpacity,
          },
        ]}
      >
        {/* Top Profile & Connection Bar */}
        <View style={styles.heroTopBar}>
          <View style={styles.profileGroup}>
            <View
              style={[
                styles.avatarWrap,
                {
                  backgroundColor: isDark ? 'rgba(56,189,248,0.14)' : '#EFF6FF',
                  borderColor: isDark ? 'rgba(56,189,248,0.3)' : '#BFDBFE',
                },
              ]}
            >
              <Text style={[styles.avatarInitials, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
                {displayInitials}
              </Text>
            </View>
            <View style={styles.profileTexts}>
              <Text style={[styles.profileName, { color: theme.text }]} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={[styles.profileSub, { color: theme.secondary }]} numberOfLines={1}>
                {data.uuIdentity
                  ? `ID: ${data.uuIdentity}`
                  : isDemoMode
                  ? 'Ukázkový režim · StudentFlow'
                  : 'StudentFlow'}
                {data.lastSyncedAt ? ` · Sync ${data.lastSyncedAt}` : ''}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {Boolean(onOpenSearch) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Rychlé hledání v aplikaci"
                onPress={onOpenSearch}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.syncIconBtn,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                    borderColor: theme.border,
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={15}
                  color={theme.text}
                />
              </Pressable>
            )}

            {Boolean(onOpenSettings) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Otevřít nastavení"
                onPress={onOpenSettings}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.syncIconBtn,
                  {
                    backgroundColor: isDark ? 'rgba(56,189,248,0.12)' : '#EFF6FF',
                    borderColor: isDark ? 'rgba(56,189,248,0.28)' : '#BFDBFE',
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons
                  name="settings-outline"
                  size={17}
                  color={isDark ? '#38BDF8' : '#2563EB'}
                />
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Přepnout vzhled (${themeMode})`}
              onPress={cycleMode}
              hitSlop={8}
              style={({ pressed }) => [
                styles.syncIconBtn,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                  borderColor: theme.border,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={
                  themeMode === 'system'
                    ? 'contrast-outline'
                    : themeMode === 'dark'
                    ? 'moon-outline'
                    : 'sunny-outline'
                }
                size={15}
                color={theme.text}
              />
            </Pressable>

            {connected && Boolean(onSyncDiary) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Synchronizovat školní data"
                disabled={isSyncing}
                onPress={onSyncDiary}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.syncIconBtn,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                    borderColor: theme.border,
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons
                  name={isSyncing ? 'refresh' : 'sync-outline'}
                  size={15}
                  color={isDark ? '#38BDF8' : '#2563EB'}
                />
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={connected ? 'Odhlásit účet Plus4U' : 'Připojit účet Plus4U'}
              onPress={connected ? onLogout : onLogin}
              style={({ pressed }) => [
                styles.authPill,
                connected ? styles.authPillConnected : styles.authPillDisconnected,
                pressed && { opacity: 0.8 },
              ]}
            >
              <View
                style={[
                  styles.pulseIndicator,
                  { backgroundColor: connected ? '#10B981' : '#F59E0B' },
                ]}
              />
              <Text
                style={[
                  styles.authPillLabel,
                  connected ? styles.authTextGreen : styles.authTextAmber,
                ]}
              >
                {isSyncing ? 'Sync...' : connected ? 'Plus4U' : sessionExpired ? 'Obnovit' : 'Připojit'}
              </Text>
            </Pressable>
          </View>
        </View>

        {sessionExpired && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Platnost přihlášení vypršela. Klepni pro obnovení přihlášení."
            onPress={onRenewLogin || onLogin}
            style={({ pressed }) => [
              styles.sessionExpiredBanner,
              {
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : '#FEF3C7',
                borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={styles.expiredBannerIconCircle}>
              <Ionicons name="alert-circle" size={20} color="#D97706" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.expiredBannerTitle, { color: isDark ? '#FBBF24' : '#92400E' }]}>
                Platnost přihlášení vypršela
              </Text>
              <Text style={[styles.expiredBannerSubtitle, { color: isDark ? '#FDE68A' : '#B45309' }]}>
                Klepni sem pro obnovení relace Plus4U a synchronizaci
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={16} color={isDark ? '#FBBF24' : '#92400E'} />
          </Pressable>
        )}

        {/* Date & Agenda Title */}
        <View style={styles.heroGreeting}>
          <View style={styles.dateChipRow}>
            <Text style={[styles.heroDate, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
              {greeting.toUpperCase()} • {todayFormatted.toUpperCase()}
            </Text>
            <View
              style={[
                styles.semesterBadge,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
                },
              ]}
            >
              <Text style={[styles.semesterBadgeText, { color: theme.secondary }]}>
                {currentSemester.code}
              </Text>
            </View>
          </View>
          <Text style={[styles.heroHeadline, { color: theme.text }]}>
            {displayName ? `Ahoj, ${displayName.split(' ')[0]}!` : 'Přehled dnešního dne'}
          </Text>
        </View>

        {/* 3 Clean Metric Tiles */}
        <View style={styles.glassTilesRow}>
          <Pressable
            onPress={() => onNavigateToTab?.('Rozvrh')}
            style={({ pressed }) => [
              styles.glassTile,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                borderColor: theme.border,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={styles.tileTopRow}>
              <View
                style={[
                  styles.tileIconCircle,
                  { backgroundColor: isDark ? 'rgba(56,189,248,0.14)' : '#EFF6FF' },
                ]}
              >
                <Ionicons name="calendar-outline" size={14} color={isDark ? '#38BDF8' : '#2563EB'} />
              </View>
              <Text style={[styles.tileNumber, { color: theme.text }]}>{todaySubjects.length}</Text>
            </View>
            <Text style={[styles.tileLabel, { color: theme.secondary }]} numberOfLines={1}>
              {todaySubjects.length === 1 ? 'Hodina dnes' : 'Hodiny dnes'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onNavigateToTab?.('Úkoly')}
            style={({ pressed }) => [
              styles.glassTile,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                borderColor: theme.border,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={styles.tileTopRow}>
              <View
                style={[
                  styles.tileIconCircle,
                  { backgroundColor: isDark ? 'rgba(192,132,252,0.14)' : '#F5F3FF' },
                ]}
              >
                <Ionicons name="checkbox-outline" size={14} color={isDark ? '#C084FC' : '#7C3AED'} />
              </View>
              <Text style={[styles.tileNumber, { color: theme.text }]}>{activeTasks.length}</Text>
            </View>
            <Text style={[styles.tileLabel, { color: theme.secondary }]} numberOfLines={1}>
              {activeTasks.length === 1 ? 'Aktivní úkol' : 'Aktivní úkoly'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onNavigateToTab?.('Učebnice')}
            style={({ pressed }) => [
              styles.glassTile,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                borderColor: theme.border,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={styles.tileTopRow}>
              <View
                style={[
                  styles.tileIconCircle,
                  { backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#ECFDF5' },
                ]}
              >
                <Ionicons name="book-outline" size={14} color={isDark ? '#34D399' : '#059669'} />
              </View>
              <Text style={[styles.tileNumber, { color: theme.text }]}>
                {cachedBooksCount}
              </Text>
            </View>
            <Text style={[styles.tileLabel, { color: theme.secondary }]} numberOfLines={1}>
              Offline knihy
            </Text>
          </Pressable>
        </View>

        {/* Demo Mode Callout when logged out & empty */}
        {!connected && !hasAnyData && Boolean(onLoadDemoData) && (
          <View
            style={[
              styles.demoBanner,
              {
                backgroundColor: isDark ? 'rgba(56,189,248,0.08)' : '#F0F9FF',
                borderColor: isDark ? 'rgba(56,189,248,0.22)' : '#BAE6FD',
              },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.demoBannerTitle, { color: theme.text }]}>
                Chceš si aplikaci nejdřív vyzkoušet?
              </Text>
              <Text style={[styles.demoBannerSub, { color: theme.secondary }]}>
                Načti ukázkový rozvrh, úkoly a zkoušky bez přihlášení k Plus4U.
              </Text>
            </View>
            <Pressable
              onPress={onLoadDemoData}
              style={({ pressed }) => [
                styles.demoBannerBtn,
                { backgroundColor: isDark ? '#0284C7' : '#2563EB' },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="sparkles" size={13} color="#FFFFFF" />
              <Text style={styles.demoBannerBtnText}>Ukázková data</Text>
            </Pressable>
          </View>
        )}
      </View>

          {/* Ongoing lesson banner if currently happening */}
      {ongoingSubject && (
        <Pressable
          onPress={() => onNavigateToTab?.('Rozvrh')}
          style={({ pressed }) => [
            styles.ongoingBanner,
            {
              backgroundColor: isDark ? 'rgba(16,185,129,0.12)' : '#ECFDF5',
              borderColor: isDark ? 'rgba(16,185,129,0.35)' : '#A7F3D0',
            },
            pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
          ]}
        >
          <View style={styles.ongoingHeaderRow}>
            <View style={styles.ongoingTagGroup}>
              <View style={[styles.pulseDot, { backgroundColor: '#10B981' }]} />
              <Text style={styles.ongoingBadgeTitle}>PRÁVĚ PROBÍHÁ VÝUKA</Text>
            </View>
            <Text style={[styles.ongoingTimeText, { color: isDark ? '#34D399' : '#059669' }]}>
              zbývá {Math.max(1, ongoingSubject.endMinutes - currentMinutes)} min (do {formatTime(ongoingSubject.endMinutes)})
            </Text>
          </View>
          <Text style={[styles.ongoingSubjectName, { color: theme.text }]}>
            {cleanSubjectName(ongoingSubject.name)}
          </Text>
          <View style={styles.ongoingMetaRow}>
            <Ionicons name="location-outline" size={13} color={theme.secondary} />
            <Text style={[styles.ongoingLocation, { color: theme.secondary }]}>
              {ongoingSubject.location} · {ongoingSubject.teacher}
            </Text>
          </View>

          {/* Mini progress bar */}
          <View
            style={[
              styles.ongoingProgressBarTrack,
              { backgroundColor: isDark ? 'rgba(16,185,129,0.2)' : 'rgba(16,185,129,0.25)' },
            ]}
          >
            <View
              style={[
                styles.ongoingProgressBarFill,
                {
                  width: `${Math.min(100, Math.max(5, Math.round(((currentMinutes - ongoingSubject.startMinutes) / (ongoingSubject.endMinutes - ongoingSubject.startMinutes)) * 100)))}%`,
                  backgroundColor: isDark ? '#34D399' : '#10B981',
                },
              ]}
            />
          </View>
        </Pressable>
      )}

          {/* Today Schedule Timeline */}
      <View style={styles.sectionWrap}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeaderTitle, { color: theme.text }]}>Dnešní výuka</Text>
          <Pressable onPress={() => onNavigateToTab?.('Rozvrh')} hitSlop={6}>
            <Text style={[styles.sectionActionLink, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
              {todaySubjects.length ? `Rozvrh (${todaySubjects.length}) →` : 'Celý rozvrh →'}
            </Text>
          </Pressable>
        </View>

        {todaySubjects.length === 0 ? (
          <Pressable
            onPress={() => onNavigateToTab?.('Rozvrh')}
            style={({ pressed }) => [
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons
              name={today === 1 || today === 7 ? 'cafe-outline' : 'sunny-outline'}
              size={28}
              color={isDark ? '#38BDF8' : '#2563EB'}
            />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {today === 1 || today === 7 ? 'Dnes je víkend · Žádná výuka' : 'Dnes nemáš žádnou výuku'}
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.secondary }]}>
              {today === 1 || today === 7
                ? 'Užij si volno! Klepni pro zobrazení rozvrhu na pondělí.'
                : 'V rozvrhu na dnešek nejsou žádné zapsané hodiny. Klepni pro ostatní dny.'}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.lessonsList}>
            {todaySubjects.map((subject) => {
              const sTheme = dynamicThemes[subject.id] ?? {
                primary: theme.blue,
                light: isDark ? 'rgba(56,189,248,0.15)' : '#EFF6FF',
                border: isDark ? 'rgba(56,189,248,0.35)' : '#BFDBFE',
                code: subject.code || 'UU.APP',
              };

              return (
                <Pressable
                  key={subject.id}
                  onPress={() => onNavigateToTab?.('Rozvrh')}
                  style={({ pressed }) => [
                    styles.lessonCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      shadowColor: theme.cardShadow,
                      shadowOpacity: theme.cardShadowOpacity,
                    },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <View style={[styles.lessonAccentBar, { backgroundColor: sTheme.primary }]} />

                  {/* Time Block */}
                  <View style={styles.lessonTimeBlock}>
                    <Text style={[styles.lessonTimeStart, { color: theme.text }]}>
                      {formatTime(subject.startMinutes)}
                    </Text>
                    <Text style={[styles.lessonTimeEnd, { color: theme.secondary }]}>
                      {formatTime(subject.endMinutes)}
                    </Text>
                    <View style={[styles.durationChip, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' }]}>
                      <Text style={[styles.durationChipText, { color: theme.secondary }]}>
                        {subject.endMinutes - subject.startMinutes}m
                      </Text>
                    </View>
                  </View>

                  {/* Main Details */}
                  <View style={styles.lessonBody}>
                    <Text style={[styles.lessonName, { color: theme.text }]}>{cleanSubjectName(subject.name)}</Text>

                    <View style={styles.lessonTagsRow}>
                      <View style={styles.locationChip}>
                        <Ionicons name="location-sharp" size={12} color={theme.secondary} />
                        <Text style={[styles.locationChipText, { color: theme.secondary }]}>
                          {subject.location ?? 'Místnost neuvedena'}
                        </Text>
                      </View>

                      <View style={[styles.codeBadge, { backgroundColor: sTheme.light, borderColor: sTheme.border }]}>
                        <Text style={[styles.codeBadgeText, { color: sTheme.primary }]}>
                          {subject.code || sTheme.code}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
        </View>

        {/* Pravý sloupec (Úkoly + Učebnice + Notifikace) */}
        <View style={isDesktop ? styles.desktopRightCol : styles.mobileRightCol}>
          {/* Upcoming Deadline Card with interactive checkbox */}
      <View style={styles.sectionWrap}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeaderTitle, { color: theme.text }]}>Nejbližší termín</Text>
          <Pressable onPress={() => onNavigateToTab?.('Úkoly')} hitSlop={6}>
            <Text style={[styles.sectionActionLink, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
              Všechny úkoly →
            </Text>
          </Pressable>
        </View>

        {nextTask ? (
          <View
            style={[
              styles.taskCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                shadowColor: theme.cardShadow,
                shadowOpacity: theme.cardShadowOpacity,
              },
            ]}
          >
            {/* Direct check toggle button */}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: nextTask.isCompleted }}
              onPress={() => onToggleTask?.(nextTask.id)}
              hitSlop={8}
              style={({ pressed }) => [
                styles.dashboardCheckbox,
                {
                  borderColor: nextTask.isCompleted ? '#10B981' : (isDark ? '#475569' : '#CBD5E1'),
                  backgroundColor: nextTask.isCompleted ? '#10B981' : 'transparent',
                },
                pressed && { opacity: 0.6 },
              ]}
            >
              {nextTask.isCompleted && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
            </Pressable>

            <Pressable
              onPress={() => onNavigateToTab?.('Úkoly')}
              style={styles.taskInfo}
            >
              <Text
                style={[
                  styles.taskTitle,
                  { color: theme.text },
                  nextTask.isCompleted && { textDecorationLine: 'line-through', color: theme.muted },
                ]}
              >
                {nextTask.title}
              </Text>
              <View style={styles.taskDateRow}>
                <Ionicons name="calendar-outline" size={13} color={theme.secondary} />
                <Text style={[styles.taskDateText, { color: theme.secondary }]}>
                  Termín: {deadlineLabel(nextTask.dueDate)}
                </Text>
              </View>
            </Pressable>

            {nextTask.sourceUrl ? (
              <Pressable
                onPress={() =>
                  onOpenSourceUrl
                    ? onOpenSourceUrl(nextTask.sourceUrl!, nextTask.title)
                    : Linking.openURL(nextTask.sourceUrl!).catch(() => undefined)
                }
                hitSlop={6}
                style={styles.urgentBadge}
              >
                <Text style={styles.urgentBadgeText}>Unicorn ↗</Text>
              </Pressable>
            ) : (
              <View style={styles.urgentBadge}>
                <Text style={styles.urgentBadgeText}>Vlastní</Text>
              </View>
            )}
          </View>

        ) : (
          <Pressable
            onPress={() => onNavigateToTab?.('Úkoly')}
            style={({ pressed }) => [
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="checkmark-circle-outline" size={26} color="#10B981" />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Všechny úkoly jsou hotové 🎉</Text>
            <Text style={[styles.emptySubtitle, { color: theme.secondary }]}>Klepni sem pro přidání nového úkolu.</Text>
          </Pressable>
        )}
      </View>

          {/* Next Exam Countdown Card */}
      {nextExam && (
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionHeaderTitle, { color: theme.text }]}>Nejbližší zkouška</Text>
            <Pressable onPress={() => onNavigateToTab?.('Zkouška')} hitSlop={6}>
              <Text style={[styles.sectionActionLink, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
                Zkoušky ({upcomingExams.length}) →
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => onNavigateToTab?.('Zkouška')}
            style={({ pressed }) => [
              styles.taskCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                shadowColor: theme.cardShadow,
                shadowOpacity: theme.cardShadowOpacity,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View
              style={[
                styles.offlineIconBox,
                {
                  backgroundColor:
                    nextExamDays !== undefined && nextExamDays <= 3
                      ? isDark
                        ? 'rgba(244,63,94,0.16)'
                        : '#FEF2F2'
                      : isDark
                      ? 'rgba(245,158,11,0.14)'
                      : '#FFFBEB',
                  borderColor:
                    nextExamDays !== undefined && nextExamDays <= 3
                      ? isDark
                        ? 'rgba(244,63,94,0.35)'
                        : '#FECDD3'
                      : isDark
                      ? 'rgba(245,158,11,0.3)'
                      : '#FDE68A',
                },
              ]}
            >
              <Ionicons
                name="school-outline"
                size={17}
                color={
                  nextExamDays !== undefined && nextExamDays <= 3
                    ? '#FB7185'
                    : isDark
                    ? '#FBBF24'
                    : '#D97706'
                }
              />
            </View>

            <View style={styles.taskInfo}>
              <Text style={[styles.taskTitle, { color: theme.text }]} numberOfLines={1}>
                {nextExam.title}
              </Text>
              <View style={styles.taskDateRow}>
                <Ionicons name="calendar-outline" size={13} color={theme.secondary} />
                <Text style={[styles.taskDateText, { color: theme.secondary }]} numberOfLines={1}>
                  {cleanSubjectName(nextExam.subjectName)}
                  {nextExam.location ? ` · ${nextExam.location}` : ''}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.examDaysChip,
                {
                  backgroundColor:
                    nextExamDays !== undefined && nextExamDays <= 3
                      ? isDark
                        ? 'rgba(244,63,94,0.16)'
                        : '#FEF2F2'
                      : isDark
                      ? 'rgba(56,189,248,0.14)'
                      : '#EFF6FF',
                  borderColor:
                    nextExamDays !== undefined && nextExamDays <= 3
                      ? isDark
                        ? 'rgba(244,63,94,0.35)'
                        : '#FECDD3'
                      : isDark
                      ? 'rgba(56,189,248,0.3)'
                      : '#BFDBFE',
                },
              ]}
            >
              <Text
                style={[
                  styles.examDaysChipText,
                  {
                    color:
                      nextExamDays !== undefined && nextExamDays <= 3
                        ? '#FB7185'
                        : isDark
                        ? '#38BDF8'
                        : '#2563EB',
                  },
                ]}
              >
                {nextExamDays === undefined
                  ? 'Termín'
                  : nextExamDays <= 0
                  ? 'Dnes!'
                  : `${nextExamDays} d`}
              </Text>
            </View>
          </Pressable>
        </View>
      )}

          {/* Offline Learning Hub Card - Tappable to open Textbooks */}
      <Pressable
        onPress={() => onNavigateToTab?.('Učebnice')}
        style={({ pressed }) => [
          styles.offlineCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            shadowColor: theme.cardShadow,
            shadowOpacity: theme.cardShadowOpacity,
          },
          pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View
          style={[
            styles.offlineIconBox,
            {
              backgroundColor: isDark ? 'rgba(16,185,129,0.14)' : '#ECFDF5',
              borderColor: isDark ? 'rgba(16,185,129,0.25)' : '#A7F3D0',
            },
          ]}
        >
          <Ionicons name="book-outline" size={18} color={isDark ? '#34D399' : '#059669'} />
        </View>
        <View style={styles.offlineTexts}>
          <Text style={[styles.offlineHeading, { color: theme.text }]}>
            Studijní materiály a učebnice
          </Text>
          <Text style={[styles.offlineDescription, { color: theme.secondary }]}>
            {cachedBooksCount > 0
              ? `${cachedBooksCount} ${cachedBooksCount === 1 ? 'učebnice uložena' : 'učebnice uloženy'} pro offline čtení.`
              : 'Stáhni si skripta do paměti a čti kdekoliv offline.'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.secondary} />
      </Pressable>

          {/* Push Notifications Status Card */}
      <View
        style={[
          styles.notifBannerCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={styles.notifBannerLeft}>
          <View style={[styles.notifIconWrap, { backgroundColor: isDark ? 'rgba(56, 189, 248, 0.12)' : '#EFF6FF' }]}>
            <Ionicons name="notifications-outline" size={17} color={isDark ? '#38BDF8' : '#2563EB'} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.notifBannerTitle, { color: theme.text }]}>Připomínky termínů</Text>
            <Text style={[styles.notifBannerSub, { color: theme.secondary }]}>
              Upozornění 24h před termínem ({currentSemester.code})
            </Text>
          </View>
        </View>
        {Boolean(onTestNotification) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Vyzkoušet notifikaci"
            onPress={onTestNotification}
            style={({ pressed }) => [
              styles.notifTestBtn,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                borderColor: theme.border,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={[styles.notifTestBtnText, { color: theme.secondary }]}>Vyzkoušet</Text>
          </Pressable>
        )}
      </View>
        </View>
      </View>

      {/* Přehled předmětů a pokrok v semestru (kliknutím otevře Hub předmětu) */}
      {subjectProgressList.length > 0 && (
        <View
          style={{
            marginTop: 18,
            padding: 18,
            borderRadius: 22,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.borderBright,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="layers-outline" size={18} color={isDark ? '#38BDF8' : '#2563EB'} />
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text }}>
                Moje předměty & pokrok
              </Text>
            </View>
            <Text style={{ fontSize: 11, fontWeight: '600', color: theme.secondary }}>
              Klikni pro Hub předmětu
            </Text>
          </View>

          <View style={{ gap: 10 }}>
            {subjectProgressList.map((item) => {
              const pct = item.total > 0 ? Math.round((item.done / item.total) * 100) : 100;
              const active = item.total - item.done;
              return (
                <Pressable
                  key={item.name}
                  onPress={() => onOpenSubjectHub?.(item.name)}
                  style={({ pressed }) => [
                    {
                      padding: 12,
                      borderRadius: 14,
                      backgroundColor: theme.surfaceElevated,
                      borderWidth: 1,
                      borderColor: theme.border,
                      gap: 7,
                    },
                    pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 13.5, fontWeight: '700', color: theme.text }}>
                      {item.name}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: active > 0 ? theme.blue : theme.success }}>
                      {item.total > 0 ? `${item.done}/${item.total} (${pct}%)` : 'Bez aktivních úkolů'}
                    </Text>
                  </View>
                  <View
                    style={{
                      height: 5,
                      borderRadius: 99,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        height: '100%',
                        width: `${pct}%`,
                        borderRadius: 99,
                        backgroundColor: pct === 100 ? '#10B981' : isDark ? '#38BDF8' : '#2563EB',
                      }}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </Screen>
  );
}

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: 20,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  heroTopBar: {
    gap: 10,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  profileGroup: {
    minWidth: 0,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  profileTexts: {
    minWidth: 0,
    flex: 1,
    gap: 1,
  },
  profileName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  profileSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  syncIconBtn: {
    justifyContent: 'center',
    alignItems: 'center',
    height: 34,
    width: 34,
    borderRadius: 10,
    borderWidth: 1,
  },
  authPill: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  authPillConnected: {
    backgroundColor: 'rgba(16,185,129,0.18)',
    borderColor: 'rgba(16,185,129,0.4)',
  },
  authPillDisconnected: {
    backgroundColor: 'rgba(245,158,11,0.18)',
    borderColor: 'rgba(245,158,11,0.4)',
  },
  pulseIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  authPillLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  authTextGreen: {
    color: '#34D399',
  },
  authTextAmber: {
    color: '#FBBF24',
  },
  sessionExpiredBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    marginTop: 2,
  },
  expiredBannerIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiredBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  expiredBannerSubtitle: {
    fontSize: 11,
    fontWeight: '500',
  },
  heroGreeting: {
    gap: 4,
  },
  dateChipRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroDate: {
    fontSize: 11,
    fontWeight: '800',
    color: '#38BDF8',
    letterSpacing: 1.2,
  },
  semesterBadge: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  semesterBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  heroHeadline: {
    fontSize: isIOS ? 24 : 22,
    fontWeight: isIOS ? '800' : '700',
    color: '#FFFFFF',
    letterSpacing: isIOS ? -0.4 : 0,
  },
  glassTilesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  glassTile: {
    minWidth: 0,
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 6,
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  tileIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileNumber: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  demoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 2,
  },
  demoBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  demoBannerSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  demoBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  demoBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  examDaysChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  examDaysChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  quickShortcutsRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  shortcutBtn: {
    minHeight: 48,
    minWidth: '43%',
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.medium,
    borderWidth: 1,
  },
  shortcutIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  ongoingBanner: {
    borderRadius: radius.medium,
    padding: 14,
    borderWidth: 1.5,
    gap: 6,
  },
  ongoingHeaderRow: {
    gap: 6,
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ongoingTagGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  ongoingBadgeTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 0.6,
  },
  ongoingTimeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  ongoingSubjectName: {
    fontSize: 16,
    fontWeight: isIOS ? '800' : '700',
  },
  ongoingMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ongoingLocation: {
    minWidth: 0,
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  ongoingProgressBarTrack: {
    height: 4,
    borderRadius: 2,
    marginTop: 2,
    overflow: 'hidden',
  },
  ongoingProgressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  sectionWrap: {
    gap: 10,
  },
  sectionHeader: {
    gap: 8,
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  sectionHeaderTitleGroup: {
    minWidth: 0,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionIconGlow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeaderTitle: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: isIOS ? '700' : '700',
    letterSpacing: -0.2,
  },
  sectionActionLink: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  badgePill: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  lessonsList: {
    gap: 10,
  },
  lessonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  lessonAccentBar: {
    width: 5,
    alignSelf: 'stretch',
  },
  lessonTimeBlock: {
    width: 64,
    paddingVertical: 14,
    paddingLeft: 12,
    alignItems: 'flex-start',
    gap: 2,
  },
  lessonTimeStart: {
    fontSize: 14,
    fontWeight: '800',
  },
  lessonTimeEnd: {
    fontSize: 11,
    fontWeight: '500',
  },
  durationChip: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginTop: 2,
  },
  durationChipText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  lessonBody: {
    minWidth: 0,
    flex: 1,
    paddingVertical: 12,
    paddingRight: 14,
    gap: 5,
  },
  lessonName: {
    fontSize: 15,
    fontWeight: isIOS ? '700' : '600',
    letterSpacing: -0.2,
  },
  lessonTagsRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  locationChip: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  locationChipText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  codeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  codeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    gap: 12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  dashboardCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskInfo: {
    minWidth: 0,
    flex: 1,
    gap: 3,
  },
  taskTitle: {
    fontSize: 14.5,
    fontWeight: isIOS ? '700' : '600',
    letterSpacing: -0.2,
  },
  taskDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  taskDateText: {
    flexShrink: 1,
    fontSize: 12,
  },
  urgentBadge: {
    backgroundColor: 'rgba(244,63,94,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  urgentBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FB7185',
  },
  emptyCard: {
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
  },
  offlineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  offlineIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineTexts: {
    minWidth: 0,
    flex: 1,
    gap: 2,
  },
  offlineHeading: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  offlineDescription: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  notifBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  notifBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  notifIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  notifBannerSub: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 1,
  },
  notifTestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  notifTestBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  mobileRightCol: {
    gap: 14,
  },
  // Dvoulícní responzivní desktop layout
  desktopTwoColContainer: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'flex-start',
    width: '100%',
  },
  desktopLeftCol: {
    flex: 6.2,
    minWidth: 0,
    gap: 16,
  },
  desktopRightCol: {
    flex: 4.8,
    minWidth: 0,
    gap: 16,
  },
});