import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { cleanSubjectName, deadlineLabel } from '../services/schoolDisplay';
import { sampleTextbooks } from '../services/sampleTextbooks';
import { isWeb, useResponsiveLayout } from '../theme/platform';
import { radius, useAppTheme, useThemeMode } from '../theme/theme';
import type { StudentData } from '../types/models';

type Props = {
  visible: boolean;
  onClose: () => void;
  data: StudentData;
  onNavigateToTab: (tabName: string) => void;
  onSelectTask?: (taskId: string) => void;
  onSelectExam?: (examId: string) => void;
  onSync?: () => void;
  onLoadDemo?: () => void;
};

type SearchResultItem = {
  id: string;
  category: 'Rychlé akce' | 'Předměty' | 'Úkoly' | 'Zkoušky' | 'Učebnice';
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accentColor: string;
  onSelect: () => void;
};

export function CommandPaletteModal({
  visible,
  onClose,
  data,
  onNavigateToTab,
  onSelectTask,
  onSelectExam,
  onSync,
  onLoadDemo,
}: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { mode, cycleMode } = useThemeMode();
  const { isSidebar, isTablet } = useResponsiveLayout();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (visible) {
      setQuery('');
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || !isWeb || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  const allItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];
    const primaryBlue = isDark ? '#38BDF8' : '#2563EB';

    // 1. Quick Actions
    items.push({
      id: 'act-theme',
      category: 'Rychlé akce',
      title: `Přepnout vzhled (${mode === 'system' ? 'Systém' : mode === 'dark' ? 'Tmavý' : 'Světlý'})`,
      subtitle: 'Změnit barevný režim aplikace',
      icon: isDark ? 'moon-outline' : 'sunny-outline',
      accentColor: '#8B5CF6',
      onSelect: () => {
        cycleMode();
        onClose();
      },
    });

    if (onSync) {
      items.push({
        id: 'act-sync',
        category: 'Rychlé akce',
        title: 'Synchronizovat Plus4U',
        subtitle: 'Aktualizovat rozvrh, úkoly a zkoušky',
        icon: 'sync-outline',
        accentColor: '#10B981',
        onSelect: () => {
          onClose();
          onSync();
        },
      });
    }

    if (onLoadDemo) {
      items.push({
        id: 'act-demo',
        category: 'Rychlé akce',
        title: 'Načíst ukázková studijní data',
        subtitle: 'Vyzkoušet rozvrh, úkoly a zkoušky nanečisto',
        icon: 'sparkles-outline',
        accentColor: '#F59E0B',
        onSelect: () => {
          onClose();
          onLoadDemo();
        },
      });
    }

    // 2. Subjects
    const uniqueSubjects = Array.from(
      new Map(data.subjects.map((s) => [cleanSubjectName(s.name).toLowerCase(), s])).values()
    );
    for (const s of uniqueSubjects) {
      items.push({
        id: `sub-${s.id}`,
        category: 'Předměty',
        title: cleanSubjectName(s.name),
        subtitle: [s.code, s.location, s.teacher].filter(Boolean).join(' · ') || 'Rozvrh výuky',
        icon: 'calendar-outline',
        accentColor: primaryBlue,
        onSelect: () => {
          onClose();
          onNavigateToTab('Rozvrh');
        },
      });
    }

    // 3. Tasks
    for (const t of data.tasks) {
      items.push({
        id: `task-${t.id}`,
        category: 'Úkoly',
        title: t.title,
        subtitle: `${cleanSubjectName(t.subjectName || 'Úkol')} · ${deadlineLabel(t.dueDate)}`,
        icon: t.isCompleted ? 'checkmark-circle' : 'checkbox-outline',
        accentColor: t.isCompleted ? '#10B981' : '#C084FC',
        onSelect: () => {
          onClose();
          onSelectTask?.(t.id);
          onNavigateToTab('Úkoly');
        },
      });
    }

    // 4. Exams
    for (const ex of data.exams ?? []) {
      items.push({
        id: `exam-${ex.id}`,
        category: 'Zkoušky',
        title: ex.title,
        subtitle: `${cleanSubjectName(ex.subjectName)} · ${ex.location || 'Termín zkoušky'}`,
        icon: 'school-outline',
        accentColor: '#F59E0B',
        onSelect: () => {
          onClose();
          onSelectExam?.(ex.id);
          onNavigateToTab('Zkouška');
        },
      });
    }

    // 5. Textbooks
    for (const b of sampleTextbooks) {
      items.push({
        id: `book-${b.id}`,
        category: 'Učebnice',
        title: b.title,
        subtitle: `${b.code} · ${b.author}`,
        icon: 'book-outline',
        accentColor: '#10B981',
        onSelect: () => {
          onClose();
          onNavigateToTab('Učebnice');
        },
      });
    }

    return items;
  }, [data, isDark, mode, cycleMode, onClose, onNavigateToTab, onSelectTask, onSelectExam, onSync, onLoadDemo]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [allItems, query]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.dialog,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              marginTop: isSidebar || isTablet ? 72 : 48,
            },
          ]}
        >
          {/* Search Input Row */}
          <View style={[styles.searchRow, { borderBottomColor: theme.border }]}>
            <Ionicons
              name="search-outline"
              size={18}
              color={isDark ? '#38BDF8' : '#2563EB'}
            />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Hledat předměty, úkoly, zkoušky, učebnice nebo akce..."
              placeholderTextColor={theme.muted}
              style={[styles.searchInput, { color: theme.text }]}
              onSubmitEditing={() => {
                if (filteredItems[0]) {
                  filteredItems[0].onSelect();
                }
              }}
            />
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={17} color={theme.secondary} />
              </Pressable>
            ) : (
              <Pressable
                onPress={onClose}
                style={[
                  styles.escBadge,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.escBadgeText, { color: theme.secondary }]}>ESC</Text>
              </Pressable>
            )}
          </View>

          {/* Results List */}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={styles.resultsScroll}
            contentContainerStyle={styles.resultsContent}
          >
            {filteredItems.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="search-outline" size={26} color={theme.muted} />
                <Text style={[styles.emptyText, { color: theme.secondary }]}>
                  Nic nenalezeno pro „{query}“
                </Text>
              </View>
            ) : (
              filteredItems.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={item.onSelect}
                  style={({ pressed, hovered }: any) => [
                    styles.resultRow,
                    (pressed || hovered) && {
                      backgroundColor: isDark
                        ? 'rgba(255,255,255,0.05)'
                        : '#F1F5F9',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: `${item.accentColor}1A` },
                    ]}
                  >
                    <Ionicons name={item.icon} size={16} color={item.accentColor} />
                  </View>
                  <View style={styles.resultTexts}>
                    <Text
                      numberOfLines={1}
                      style={[styles.resultTitle, { color: theme.text }]}
                    >
                      {item.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.resultSub, { color: theme.secondary }]}
                    >
                      {item.subtitle}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.categoryTag,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.05)'
                          : '#F8FAFC',
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.categoryTagText, { color: theme.secondary }]}>
                      {item.category}
                    </Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 600,
    maxHeight: '78%',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.35,
    shadowRadius: 26,
    elevation: 18,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    minHeight: 28,
    padding: 0,
  },
  escBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  escBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  resultsScroll: {
    flexGrow: 0,
  },
  resultsContent: {
    padding: 8,
    gap: 2,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.small,
    gap: 11,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTexts: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  resultTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  resultSub: {
    fontSize: 11.5,
  },
  categoryTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  categoryTagText: {
    fontSize: 10,
    fontWeight: '600',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
