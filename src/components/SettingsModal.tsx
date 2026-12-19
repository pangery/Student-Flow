import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { exportIcsCalendar } from '../services/icsExport';
import { sendInstantTestNotification } from '../services/notifications';
import {
  type AppPreferences,
  clearTextbookAndBookingCache,
  DEFAULT_PREFERENCES,
  getOfflineCacheSummary,
  loadPreferences,
  savePreferences,
} from '../services/preferences';
import { type ThemeModePreference, useAppTheme, useThemeMode } from '../theme/theme';
import type { ExamItem, Subject } from '../types/models';

type Props = {
  visible: boolean;
  studentName?: string;
  uuIdentity?: string;
  subjects: Subject[];
  exams: ExamItem[];
  onClose: () => void;
  onSyncNow?: () => void;
};

const THEME_OPTIONS: { key: ThemeModePreference; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'system', label: 'Systém', icon: 'phone-portrait-outline' },
  { key: 'light', label: 'Světlý', icon: 'sunny-outline' },
  { key: 'dark', label: 'Tmavý', icon: 'moon-outline' },
];

export function SettingsModal({
  visible,
  studentName,
  uuIdentity,
  subjects,
  exams,
  onClose,
  onSyncNow,
}: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { mode, setMode } = useThemeMode();
  const insets = useSafeAreaInsets();

  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [cacheInfo, setCacheInfo] = useState<{ keyCount: number; approxKb: number }>({
    keyCount: 0,
    approxKb: 0,
  });

  useEffect(() => {
    if (!visible) return;
    loadPreferences().then(setPrefs);
    getOfflineCacheSummary().then(setCacheInfo);
  }, [visible]);

  const updatePref = <K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      savePreferences(next);
      return next;
    });
  };

  const handleClearCache = () => {
    Alert.alert(
      'Vyčistit offline mezipaměť?',
      'Smaže stažená offline skripta a lokální cache termínů. Tvůj účet Plus4U i vlastní poznámky zůstanou zachovány.',
      [
        { text: 'Zrušit', style: 'cancel' },
        {
          text: 'Vyčistit',
          style: 'destructive',
          onPress: async () => {
            const removed = await clearTextbookAndBookingCache();
            const updated = await getOfflineCacheSummary();
            setCacheInfo(updated);
            Alert.alert('Hotovo', `Offline mezipaměť byla vyčištěna (${removed} položek).`);
          },
        },
      ]
    );
  };

  const handleTestNotification = async () => {
    try {
      await sendInstantTestNotification();
      Alert.alert('Oznámení odesláno', 'Testovací notifikace byla naplánována.');
    } catch {
      Alert.alert('Notifikace', 'Testovací oznámení vyžaduje povolená oznámení v systému.');
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.borderBright,
              paddingBottom: Math.max(insets.bottom + 12, 20),
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View style={styles.headerLeft}>
              <View style={[styles.iconCircle, { backgroundColor: isDark ? 'rgba(56,189,248,0.14)' : '#EFF6FF' }]}>
                <Ionicons name="settings-outline" size={20} color={isDark ? '#38BDF8' : '#2563EB'} />
              </View>
              <View>
                <Text style={[styles.headerTitle, { color: theme.text }]}>Nastavení StudentFlow</Text>
                <Text style={[styles.headerSub, { color: theme.secondary }]}>
                  {studentName ? `${studentName}${uuIdentity ? ` · ${uuIdentity}` : ''}` : 'Nepřihlášený režim'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Ionicons name="close" size={18} color={theme.text} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {/* Vzhled */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.secondary }]}>VZHLED APLIKACE</Text>
              <View style={styles.themeRow}>
                {THEME_OPTIONS.map((opt) => {
                  const active = mode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setMode(opt.key)}
                      style={[
                        styles.themePill,
                        {
                          backgroundColor: active
                            ? isDark
                              ? 'rgba(56,189,248,0.18)'
                              : '#EFF6FF'
                            : theme.surfaceElevated,
                          borderColor: active ? (isDark ? '#38BDF8' : '#2563EB') : theme.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={opt.icon}
                        size={17}
                        color={active ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary}
                      />
                      <Text
                        style={[
                          styles.themePillText,
                          { color: active ? (isDark ? '#38BDF8' : '#2563EB') : theme.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Notifikace */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.secondary }]}>CHYTRÁ OZNÁMENÍ</Text>
              <View style={[styles.groupBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <View style={[styles.row, { borderBottomColor: theme.border, borderBottomWidth: 1 }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>Připomínka před hodinou</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      15 minut před začátkem s číslem učebny
                    </Text>
                  </View>
                  <Switch
                    value={prefs.notifyBeforeClass}
                    onValueChange={(v) => updatePref('notifyBeforeClass', v)}
                    trackColor={{ false: theme.surfaceVariant, true: '#2563EB' }}
                  />
                </View>

                <View style={[styles.row, { borderBottomColor: theme.border, borderBottomWidth: 1 }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>Termíny odevzdání úkolů</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      24 hodin před deadlinem v uuStudyEngine
                    </Text>
                  </View>
                  <Switch
                    value={prefs.notifyBeforeTask}
                    onValueChange={(v) => updatePref('notifyBeforeTask', v)}
                    trackColor={{ false: theme.surfaceVariant, true: '#2563EB' }}
                  />
                </View>

                <View style={[styles.row, { borderBottomColor: theme.border, borderBottomWidth: 1 }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>Ranní přehled rozvrhu</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      Každé ráno v 7:30 shrnutí dnešní výuky
                    </Text>
                  </View>
                  <Switch
                    value={prefs.morningDigestEnabled}
                    onValueChange={(v) => updatePref('morningDigestEnabled', v)}
                    trackColor={{ false: theme.surfaceVariant, true: '#2563EB' }}
                  />
                </View>

                <View style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>Připomínky zkoušek</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      Upozornění 24 h před testem či ústní zkouškou
                    </Text>
                  </View>
                  <Switch
                    value={prefs.examReminderEnabled}
                    onValueChange={(v) => updatePref('examReminderEnabled', v)}
                    trackColor={{ false: theme.surfaceVariant, true: '#2563EB' }}
                  />
                </View>
              </View>
            </View>

            {/* Export & Úložiště */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.secondary }]}>DATA, KALENDÁŘ & CACHE</Text>
              <View style={styles.actionStack}>
                <Pressable
                  onPress={() => exportIcsCalendar(subjects, exams)}
                  style={[styles.actionBtn, { backgroundColor: isDark ? 'rgba(16,185,129,0.14)' : '#ECFDF5', borderColor: isDark ? 'rgba(16,185,129,0.3)' : '#A7F3D0' }]}
                >
                  <Ionicons name="calendar-outline" size={18} color={theme.success} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>Exportovat do kalendáře (.ics)</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      Apple Kalendář / Google Kalendář ({subjects.length} hodin, {exams.length} zkoušek)
                    </Text>
                  </View>
                  <Ionicons name="download-outline" size={18} color={theme.success} />
                </Pressable>

                <Pressable
                  onPress={handleTestNotification}
                  style={[styles.actionBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                >
                  <Ionicons name="notifications-outline" size={18} color={theme.blue} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>Otestovat notifikaci</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      Ověří funkčnost lokálních připomínek
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.muted} />
                </Pressable>

                {onSyncNow && (
                  <Pressable
                    onPress={() => {
                      onClose();
                      onSyncNow();
                    }}
                    style={[styles.actionBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                  >
                    <Ionicons name="sync-outline" size={18} color={theme.cyan} />
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: theme.text }]}>Vynutit synchronizaci Plus4U</Text>
                      <Text style={[styles.rowSub, { color: theme.secondary }]}>
                        Stáhne aktuální rozvrh, úkoly i zkoušky
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.muted} />
                  </Pressable>
                )}

                <Pressable
                  onPress={handleClearCache}
                  style={[styles.actionBtn, { backgroundColor: isDark ? 'rgba(244,63,94,0.1)' : '#FFF1F2', borderColor: isDark ? 'rgba(244,63,94,0.28)' : '#FECDD3' }]}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.danger }]}>Vyčistit offline mezipaměť</Text>
                    <Text style={[styles.rowSub, { color: theme.secondary }]}>
                      Uloženo {cacheInfo.keyCount} záznamů (~{cacheInfo.approxKb} KB)
                    </Text>
                  </View>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 18,
    gap: 20,
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1.2,
  },
  themePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  groupBox: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12,
  },
  actionStack: {
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
  },
});
