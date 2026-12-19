import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { cleanSubjectName, deadlineLabel, isPureTask, schoolStateLabel } from '../services/schoolDisplay';
import { getSemesterForDate, isDateInCurrentSemester } from '../services/semester';
import { BottomSheet } from '../components/BottomSheet';
import { Screen } from '../components/Screen';
import { isIOS, useResponsiveLayout } from '../theme/platform';
import { getSubjectThemes, radius, spacing, useAppTheme } from '../theme/theme';
import type { Subject, TaskItem } from '../types/models';

type TaskFilter = 'all' | 'active' | 'done';

type Props = {
  tasks: TaskItem[];
  subjects?: Subject[];
  initialSelectedTaskId?: string | null;
  initialSelectedSubjectId?: string | null;
  onToggle: (id: string) => void;
  onAddTask?: (task: TaskItem) => void;
  onUpdateTask?: (task: TaskItem) => void;
  onDeleteTask?: (id: string) => void;
  onOpenSourceUrl?: (url: string, title?: string) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
};

export function TasksScreen({
  tasks,
  subjects = [],
  initialSelectedTaskId,
  initialSelectedSubjectId,
  onToggle,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onOpenSourceUrl,
  onRefresh,
  isRefreshing = false,
}: Props) {
  const subjectChoices = useMemo(
    () => Array.from(new Map(subjects.map((subject) => [cleanSubjectName(subject.name).toLowerCase(), subject])).values()),
    [subjects]
  );
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const dynamicThemes = useMemo(() => getSubjectThemes(isDark), [isDark]);
  const { isTwoColumn: isDesktop } = useResponsiveLayout();

  const currentSemester = useMemo(() => getSemesterForDate(), []);
  const [semesterScope, setSemesterScope] = useState<'current' | 'all'>('current');
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(
    initialSelectedSubjectId ?? null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(
    initialSelectedTaskId ?? null
  );

  useEffect(() => {
    if (initialSelectedSubjectId !== undefined) {
      setSelectedSubjectId(initialSelectedSubjectId);
    }
  }, [initialSelectedSubjectId]);

  useEffect(() => {
    if (initialSelectedTaskId) {
      setHighlightedTaskId(initialSelectedTaskId);
    }
  }, [initialSelectedTaskId]);

  // New task form state
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState<string>('');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [newDaysAhead, setNewDaysAhead] = useState<number>(2);
  const [newNotes, setNewNotes] = useState('');

  // 1. Semester-scoped pure tasks (striktně načítá JEN úkoly, vylučuje zkoušky a testy)
  const scopedTasks = useMemo(() => {
    return tasks
      .filter(isPureTask)
      .filter((t) => {
        if (semesterScope === 'current') {
          return isDateInCurrentSemester(t.dueDate, currentSemester);
        }
        return true;
      });
  }, [tasks, semesterScope, currentSemester]);

  // Dostupné předměty s počítadlem úkolů pro filtrování (striktně deduplikované podle normalizovaného názvu)
  const availableSubjects = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number; matchedSubjectIds: Set<string> }>();

    for (const t of scopedTasks) {
      const canonicalName = cleanSubjectName(t.subjectName || 'Ostatní');
      const normKey = canonicalName.toLowerCase();
      const existing = map.get(normKey);
      if (existing) {
        existing.count += 1;
        if (t.subjectId) existing.matchedSubjectIds.add(t.subjectId);
        if (t.subjectName) existing.matchedSubjectIds.add(t.subjectName);
      } else {
        const ids = new Set<string>();
        if (t.subjectId) ids.add(t.subjectId);
        if (t.subjectName) ids.add(t.subjectName);
        map.set(normKey, {
          id: normKey,
          name: canonicalName,
          count: 1,
          matchedSubjectIds: ids,
        });
      }
    }

    // Doplnit předměty ze seznamu, které zatím nemají úkoly
    for (const sub of subjects) {
      const canonicalName = cleanSubjectName(sub.name);
      const normKey = canonicalName.toLowerCase();
      const existing = map.get(normKey);
      if (existing) {
        if (sub.id) existing.matchedSubjectIds.add(sub.id);
        if (sub.name) existing.matchedSubjectIds.add(sub.name);
      } else {
        const ids = new Set<string>();
        if (sub.id) ids.add(sub.id);
        if (sub.name) ids.add(sub.name);
        map.set(normKey, {
          id: normKey,
          name: canonicalName,
          count: 0,
          matchedSubjectIds: ids,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [scopedTasks, subjects]);

  const { doneCount, activeCount, progressPercent } = useMemo(() => {
    const done = scopedTasks.filter((task) => task.isCompleted).length;
    const active = scopedTasks.length - done;
    const pct = scopedTasks.length ? Math.round((done / scopedTasks.length) * 100) : 0;
    return { doneCount: done, activeCount: active, progressPercent: pct };
  }, [scopedTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTasks
      .filter((t) => {
        if (!selectedSubjectId) return true;
        const canonical = cleanSubjectName(t.subjectName || 'Ostatní').toLowerCase();
        if (canonical === selectedSubjectId.toLowerCase()) return true;
        const matched = availableSubjects.find((s) => s.id === selectedSubjectId);
        if (matched) {
          if (t.subjectId && matched.matchedSubjectIds.has(t.subjectId)) return true;
          if (t.subjectName && matched.matchedSubjectIds.has(t.subjectName)) return true;
        }
        return false;
      })
      .filter((t) => {
        if (filter === 'active') return !t.isCompleted;
        if (filter === 'done') return t.isCompleted;
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          (t.subjectName && t.subjectName.toLowerCase().includes(q)) ||
          (t.notes && t.notes.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.isCompleted !== b.isCompleted) {
          return a.isCompleted ? 1 : -1;
        }
        const timeA = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const timeB = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        return timeA - timeB;
      });
  }, [scopedTasks, selectedSubjectId, availableSubjects, filter, searchQuery]);

  const handleOpenEditTask = (task: TaskItem) => {
    if (task.source === 'unicorn') return;
    setEditingTaskId(task.id);
    setNewTitle(task.title);
    setNewSubjectId(task.subjectId || '');
    setNewPriority(task.priority || 'medium');
    setNewNotes(task.notes || '');
    if (task.dueDate) {
      const diff = Math.max(
        1,
        Math.ceil((new Date(task.dueDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000)
      );
      setNewDaysAhead(diff);
    } else {
      setNewDaysAhead(2);
    }
    setModalVisible(true);
  };

  const handleCreateTask = () => {
    if (!newTitle.trim()) {
      Alert.alert('Chybí název', 'Zadej prosím název úkolu.');
      return;
    }

    const dueDateObj = new Date();
    dueDateObj.setDate(dueDateObj.getDate() + newDaysAhead);

    const chosenSubject = subjects.find((s) => s.id === newSubjectId);

    if (editingTaskId) {
      const existing = tasks.find((t) => t.id === editingTaskId);
      if (existing && onUpdateTask) {
        onUpdateTask({
          ...existing,
          title: newTitle.trim(),
          dueDate: dueDateObj.toISOString(),
          subjectId: newSubjectId,
          subjectName: chosenSubject?.name || existing.subjectName || 'Všeobecné',
          priority: newPriority,
          notes: newNotes.trim() || undefined,
        });
      }
    } else {
      const newTask: TaskItem = {
        id: 'local_task_' + Date.now(),
        title: newTitle.trim(),
        dueDate: dueDateObj.toISOString(),
        isCompleted: false,
        subjectId: newSubjectId,
        subjectName: chosenSubject?.name || 'Všeobecné',
        priority: newPriority,
        notes: newNotes.trim() || undefined,
      };

      if (onAddTask) {
        onAddTask(newTask);
      }
    }

    // Reset and close
    setEditingTaskId(null);
    setNewTitle('');
    setNewNotes('');
    setNewDaysAhead(2);
    setModalVisible(false);
  };

  const confirmDelete = (task: TaskItem) => {
    Alert.alert(
      'Smazat úkol',
      `Opravdu chceš smazat úkol „${task.title}“?`,
      [
        { text: 'Zrušit', style: 'cancel' },
        {
          text: 'Smazat',
          style: 'destructive',
          onPress: () => onDeleteTask?.(task.id),
        },
      ]
    );
  };

  return (
    <Screen onRefresh={onRefresh} refreshing={isRefreshing}>
      {/* Header with Title and Add Button */}
      <View style={styles.headerRow}>
        <View style={styles.headerGroup}>
          <Text style={[styles.headerEyebrow, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
            STUDIJNÍ POVINNOSTI
          </Text>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Úkoly</Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {Boolean(onRefresh) && (
            <Pressable
              onPress={onRefresh}
              disabled={isRefreshing}
              hitSlop={8}
              style={({ pressed }) => [
                styles.iconActionBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name="sync-outline"
                size={16}
                color={isDark ? '#38BDF8' : '#2563EB'}
              />
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              setEditingTaskId(null);
              setNewTitle('');
              setNewNotes('');
              setNewSubjectId('');
              setModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.addBtn,
              {
                backgroundColor: isDark ? '#2563EB' : '#0F172A',
                borderColor: isDark ? '#38BDF8' : '#0F172A',
              },
              pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
            ]}
          >
            <Ionicons name="add" size={17} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Nový úkol</Text>
          </Pressable>
        </View>
      </View>

      {/* Compact Progress Overview Bar */}
      <View
        style={[
          styles.overviewCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={styles.overviewInfo}>
          <View style={styles.overviewTopRow}>
            <Text style={[styles.overviewTitle, { color: theme.text }]}>
              {doneCount === scopedTasks.length && scopedTasks.length > 0
                ? 'Všechny úkoly hotové 🎉'
                : 'Průběh plnění úkolů'}
            </Text>
            <Text style={[styles.overviewPercentBadge, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
              {doneCount}/{scopedTasks.length} ({progressPercent}%)
            </Text>
          </View>

          <View
            style={[
              styles.progressBarTrack,
              { backgroundColor: isDark ? '#1E293B' : '#E2E8F0' },
            ]}
          >
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: isDark ? '#38BDF8' : '#2563EB',
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Search Input Bar */}
      <View
        style={[
          styles.searchBar,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <Ionicons name="search-outline" size={17} color={theme.secondary} />
        <TextInput
          placeholder="Hledat v úkolech a poznámkách..."
          placeholderTextColor={theme.muted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[styles.searchInput, { color: theme.text }]}
        />
        {searchQuery.length > 0 && (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={17} color={theme.secondary} />
          </Pressable>
        )}
      </View>

      {/* Unified Status & Scope Bar */}
      <View style={styles.filterToolbarRow}>
        <View
          style={[
            styles.segmentedGroup,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {([
            ['all', `Vše (${scopedTasks.length})`],
            ['active', `Aktivní (${activeCount})`],
            ['done', `Hotové (${doneCount})`],
          ] as const).map(([key, label]) => {
            const active = filter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setFilter(key)}
                style={[
                  styles.segmentBtn,
                  active && {
                    backgroundColor: isDark ? '#2563EB' : '#0F172A',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentBtnText,
                    { color: active ? '#FFFFFF' : theme.secondary },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: semesterScope === 'all' }}
          onPress={() => setSemesterScope(semesterScope === 'current' ? 'all' : 'current')}
          style={[
            styles.scopeToggleChip,
            semesterScope === 'all'
              ? {
                  backgroundColor: isDark ? 'rgba(56,189,248,0.14)' : '#EFF6FF',
                  borderColor: isDark ? '#38BDF8' : '#2563EB',
                }
              : {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
          ]}
        >
          <Ionicons
            name={semesterScope === 'current' ? 'school-outline' : 'archive-outline'}
            size={13}
            color={semesterScope === 'all' ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary}
          />
          <Text
            style={[
              styles.scopeToggleText,
              {
                color: semesterScope === 'all' ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary,
              },
            ]}
          >
            {semesterScope === 'current' ? currentSemester.code : 'Archiv'}
          </Text>
        </Pressable>
      </View>

      {/* Subject Filter Bar (filtrování úkolů podle předmětu) */}
      <View style={styles.subjectFilterScroll}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subjectFilterContainer}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zobrazit úkoly všech předmětů"
            onPress={() => setSelectedSubjectId(null)}
            style={[
              styles.subjectFilterChip,
              !selectedSubjectId
                ? {
                    backgroundColor: isDark ? '#2563EB' : '#0F172A',
                    borderColor: isDark ? '#38BDF8' : '#0F172A',
                  }
                : {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
            ]}
          >
            <Ionicons
              name="layers-outline"
              size={13}
              color={!selectedSubjectId ? '#FFFFFF' : theme.secondary}
            />
            <Text
              style={[
                styles.subjectFilterChipText,
                { color: !selectedSubjectId ? '#FFFFFF' : theme.text },
              ]}
            >
              Všechny předměty
            </Text>
            <View
              style={[
                styles.subjectFilterCount,
                {
                  backgroundColor: !selectedSubjectId
                    ? 'rgba(255,255,255,0.2)'
                    : isDark
                    ? 'rgba(255,255,255,0.08)'
                    : '#F1F5F9',
                },
              ]}
            >
              <Text
                style={[
                  styles.subjectFilterCountText,
                  { color: !selectedSubjectId ? '#FFFFFF' : theme.secondary },
                ]}
              >
                {scopedTasks.length}
              </Text>
            </View>
          </Pressable>

          {availableSubjects.map((sub) => {
            const isSelected =
              selectedSubjectId === sub.id ||
              selectedSubjectId === sub.name ||
              (selectedSubjectId && sub.name.toLowerCase() === selectedSubjectId.toLowerCase());
            const sTheme = dynamicThemes[sub.id];
            const dotColor = sTheme?.primary || (isDark ? '#38BDF8' : '#2563EB');

            return (
              <Pressable
                key={sub.id}
                accessibilityRole="button"
                accessibilityLabel={`Filtrovat úkoly předmětu ${sub.name}`}
                onPress={() => setSelectedSubjectId(isSelected ? null : sub.id)}
                style={[
                  styles.subjectFilterChip,
                  isSelected
                    ? {
                        backgroundColor: isDark ? '#1E293B' : '#EFF6FF',
                        borderColor: isDark ? '#38BDF8' : '#2563EB',
                      }
                    : {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                ]}
              >
                <View style={[styles.subjectFilterDot, { backgroundColor: dotColor }]} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.subjectFilterChipText,
                    {
                      color: isSelected
                        ? isDark
                          ? '#38BDF8'
                          : '#2563EB'
                        : theme.text,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                >
                  {sub.name}
                </Text>
                <View
                  style={[
                    styles.subjectFilterCount,
                    {
                      backgroundColor: isSelected
                        ? isDark
                          ? 'rgba(56,189,248,0.2)'
                          : '#DBEAFE'
                        : isDark
                        ? 'rgba(255,255,255,0.08)'
                        : '#F1F5F9',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.subjectFilterCountText,
                      {
                        color: isSelected
                          ? isDark
                            ? '#38BDF8'
                            : '#2563EB'
                          : theme.secondary,
                      },
                    ]}
                  >
                    {sub.count}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Task List */}
      <View style={[styles.taskList, isDesktop && styles.desktopTasksGrid]}>
        {filteredTasks.length === 0 ? (
          <View
            style={[
              styles.emptyStateCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.emptyIconWrap,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9' },
              ]}
            >
              <Ionicons
                name={filter === 'done' ? 'trophy-outline' : 'sparkles-outline'}
                size={28}
                color={isDark ? '#38BDF8' : '#2563EB'}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {searchQuery
                ? 'Žádný úkol neodpovídá hledání'
                : filter === 'done'
                ? 'Zatím nemáš žádné dokončené úkoly'
                : 'Žádné aktivní úkoly'}
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.secondary }]}>
              {searchQuery
                ? 'Zkus upravit hledaný výraz.'
                : 'Můžeš si přidat nový úkol tlačítkem nahoře.'}
            </Text>
          </View>
        ) : (
          filteredTasks.map((task) => {
            const isDone = task.isCompleted;
            const dueDateObj = new Date(task.dueDate);
            const daysLeft = Math.ceil(
              (dueDateObj.setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000
            );

            const sTheme = task.subjectId ? dynamicThemes[task.subjectId] : undefined;

            const isHighlighted = highlightedTaskId === task.id;

            return (
              <View
                key={task.id}
                style={[
                  styles.taskCard,
                  isDesktop && styles.desktopTaskCard,
                  {
                    backgroundColor: isDone
                      ? isDark
                        ? 'rgba(17,24,39,0.5)'
                        : '#F8FAFC'
                      : theme.surface,
                    borderColor: isHighlighted
                      ? isDark ? '#38BDF8' : '#2563EB'
                      : theme.border,
                    borderWidth: isHighlighted ? 2 : 1,
                    shadowColor: theme.cardShadow,
                    shadowOpacity: isDone ? 0 : theme.cardShadowOpacity,
                  },
                ]}
              >
                {/* Checkbox button */}
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isDone }}
                  onPress={() => onToggle(task.id)}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.checkCircle,
                    {
                      borderColor: isDone ? '#10B981' : isDark ? '#475569' : '#CBD5E1',
                      backgroundColor: isDone ? '#10B981' : 'transparent',
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  {isDone && <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
                </Pressable>

                {/* Task Details */}
                <View style={styles.taskContent}>
                  <Pressable onPress={() => onToggle(task.id)}>
                    <Text
                      style={[
                        styles.taskTitle,
                        { color: isDone ? theme.muted : theme.text },
                        isDone && styles.taskTitleDone,
                      ]}
                    >
                      {task.title}
                    </Text>
                  </Pressable>

                  {Boolean(task.sourceUrl) && (
                    <Pressable
                      onPress={() =>
                        onOpenSourceUrl
                          ? onOpenSourceUrl(task.sourceUrl!, task.title)
                          : Linking.openURL(task.sourceUrl!).catch(() =>
                              Alert.alert('Nelze otevřít odkaz')
                            )
                      }
                      hitSlop={4}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}
                    >
                      <Ionicons name="open-outline" size={12} color={isDark ? '#38BDF8' : '#2563EB'} />
                      <Text style={{ fontSize: 11.5, color: isDark ? '#38BDF8' : '#2563EB', fontWeight: '600' }}>
                        Zadání v Unicornu ({schoolStateLabel(task.sourceState)}) ↗
                      </Text>
                    </Pressable>
                  )}

                  {/* Notes snippet if present */}
                  {Boolean(task.notes) && (
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.taskNotesText,
                        { color: isDone ? theme.muted : theme.secondary },
                      ]}
                    >
                      {task.notes}
                    </Text>
                  )}

                  {/* Metadata Row: Subject Tag + Priority + Due Date */}
                  <View style={styles.taskMetaRow}>
                    {/* Subject badge if available */}
                    {Boolean(task.subjectName) && (
                      <View
                        style={[
                          styles.subjectBadge,
                          {
                            backgroundColor: sTheme?.light || (isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9'),
                            borderColor: sTheme?.border || theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.subjectBadgeText,
                            { color: sTheme?.primary || theme.secondary },
                          ]}
                        >
                          {cleanSubjectName(sTheme?.code || task.subjectName)}
                        </Text>
                      </View>
                    )}

                    {/* Priority badge */}
                    {task.priority && !isDone && (
                      <View
                        style={[
                          styles.priorityBadge,
                          task.priority === 'high'
                            ? {
                                backgroundColor: isDark ? 'rgba(244,63,94,0.15)' : '#FFF1F2',
                                borderColor: isDark ? 'rgba(244,63,94,0.35)' : '#FECDD3',
                              }
                            : task.priority === 'medium'
                            ? {
                                backgroundColor: isDark ? 'rgba(245,158,11,0.15)' : '#FFFBEB',
                                borderColor: isDark ? 'rgba(245,158,11,0.35)' : '#FDE68A',
                              }
                            : {
                                backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5',
                                borderColor: isDark ? 'rgba(16,185,129,0.35)' : '#A7F3D0',
                              },
                        ]}
                      >
                        <View
                          style={[
                            styles.priorityDot,
                            {
                              backgroundColor:
                                task.priority === 'high'
                                  ? '#FB7185'
                                  : task.priority === 'medium'
                                  ? '#F59E0B'
                                  : '#10B981',
                            },
                          ]}
                        />
                        <Text
                          style={[
                            styles.priorityText,
                            {
                              color:
                                task.priority === 'high'
                                  ? isDark ? '#FB7185' : '#E11D48'
                                  : task.priority === 'medium'
                                  ? isDark ? '#FBBF24' : '#D97706'
                                  : isDark ? '#34D399' : '#059669',
                            },
                          ]}
                        >
                          {task.priority === 'high'
                            ? 'Vysoká'
                            : task.priority === 'medium'
                            ? 'Střední'
                            : 'Nízká'}
                        </Text>
                      </View>
                    )}

                    {/* Due Date & relative countdown */}
                    <View style={styles.dateTag}>
                      <Ionicons
                        name="calendar-outline"
                        size={11.5}
                        color={theme.secondary}
                      />
                      <Text style={[styles.dateText, { color: theme.secondary }]}>
                        {deadlineLabel(task.dueDate)}
                      </Text>
                    </View>

                    {isDone ? (
                      <View
                        style={[
                          styles.daysLeftBadge,
                          {
                            backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5',
                            borderWidth: 1,
                            borderColor: isDark ? 'rgba(16,185,129,0.35)' : '#A7F3D0',
                          },
                        ]}
                      >
                        <Text style={[styles.daysLeftText, { color: isDark ? '#34D399' : '#059669', fontWeight: '800' }]}>
                          ✓ Hotovo
                        </Text>
                      </View>
                    ) : Number.isFinite(daysLeft) ? (
                      <View
                        style={[
                          styles.daysLeftBadge,
                          daysLeft < 0
                            ? {
                                backgroundColor: isDark ? 'rgba(239,68,68,0.15)' : '#FEF2F2',
                                borderWidth: 1,
                                borderColor: isDark ? 'rgba(239,68,68,0.35)' : '#FECACA',
                              }
                            : daysLeft <= 1
                            ? {
                                backgroundColor: isDark ? 'rgba(245,158,11,0.15)' : '#FFFBEB',
                                borderWidth: 1,
                                borderColor: isDark ? 'rgba(245,158,11,0.35)' : '#FDE68A',
                              }
                            : {
                                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
                                borderWidth: 1,
                                borderColor: theme.border,
                              },
                        ]}
                      >
                        <Text
                          style={[
                            styles.daysLeftText,
                            daysLeft < 0
                              ? { color: '#EF4444', fontWeight: '800' }
                              : daysLeft <= 1
                              ? { color: isDark ? '#FBBF24' : '#D97706', fontWeight: '800' }
                              : { color: theme.secondary, fontWeight: '700' },
                          ]}
                        >
                          {daysLeft < 0
                            ? `Po termínu (${Math.abs(daysLeft)}d)`
                            : daysLeft === 0
                            ? 'Dnes!'
                            : daysLeft === 1
                            ? 'Zítra'
                            : `Za ${daysLeft} dní`}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Edit & Delete buttons for custom tasks */}
                {!task.source && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                    {Boolean(onUpdateTask) && (
                      <Pressable
                        onPress={() => handleOpenEditTask(task)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Upravit úkol"
                        style={({ pressed }) => [
                          styles.trashBtn,
                          pressed && { opacity: 0.5 },
                        ]}
                      >
                        <Ionicons
                          name="create-outline"
                          size={17}
                          color={isDark ? '#64748B' : '#94A3B8'}
                        />
                      </Pressable>
                    )}
                    {Boolean(onDeleteTask) && (
                      <Pressable
                        onPress={() => confirmDelete(task)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Smazat úkol"
                        style={({ pressed }) => [
                          styles.trashBtn,
                          pressed && { opacity: 0.5 },
                        ]}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={17}
                          color={isDark ? '#64748B' : '#94A3B8'}
                        />
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            );
          })
        )}
      </View>

      {/* New Task Modal Sheet */}
      <BottomSheet visible={modalVisible} onClose={() => setModalVisible(false)}>
            <View
              style={[
                styles.sheetHandle,
                { backgroundColor: isDark ? '#374151' : '#E2E8F0' },
              ]}
            />

            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.modalTitle, { color: theme.text }]}>
                  {editingTaskId ? 'Upravit úkol' : 'Nový úkol'}
                </Text>
                <Text style={[styles.modalSub, { color: theme.secondary }]}>
                  {editingTaskId
                    ? 'Uprav název, předmět, prioritu nebo poznámku'
                    : 'Přidej si povinnost a nastav termín'}
                </Text>
              </View>

              <Pressable
                onPress={() => setModalVisible(false)}
                accessibilityRole="button" accessibilityLabel="Zavřít okno"
                style={({ pressed }) => [
                  styles.closeModalBtn,
                  { backgroundColor: isDark ? '#1F2937' : '#F1F5F9' },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons name="close" size={20} color={theme.text} />
              </Pressable>
            </View>

            <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalForm}>
              {/* Task Title Input */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.text }]}>Název úkolu *</Text>
                <TextInput
                  placeholder="např. Odevzdat semestrální projekt"
                  placeholderTextColor={theme.muted}
                  value={newTitle}
                  onChangeText={setNewTitle}
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDark ? '#1F2937' : '#F8FAFC',
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
              </View>

              {/* Subject Selector */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.text }]}>Předmět</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  <Pressable onPress={() => setNewSubjectId('')} style={[styles.subjectChip, { backgroundColor: !newSubjectId ? '#2563EB' : theme.surface, borderColor: theme.border }]}>
                    <Text style={[styles.subjectChipText, { color: !newSubjectId ? '#FFFFFF' : theme.text }]}>Bez předmětu</Text>
                  </Pressable>
                  {subjectChoices.map((sub) => {
                    const isSelected = newSubjectId === sub.id;
                    const sTheme = dynamicThemes[sub.id];

                    return (
                      <Pressable
                        key={sub.id}
                        onPress={() => setNewSubjectId(sub.id)}
                        style={[
                          styles.subjectChip,
                          {
                            backgroundColor: isSelected
                              ? isDark
                                ? '#2563EB'
                                : '#0F172A'
                              : isDark
                              ? '#1F2937'
                              : '#F1F5F9',
                            borderColor: isSelected
                              ? isDark
                                ? '#38BDF8'
                                : '#0F172A'
                              : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.subjectChipText,
                            {
                              color: isSelected
                                ? '#FFFFFF'
                                : isDark
                                ? '#CBD5E1'
                                : '#475569',
                              fontWeight: isSelected ? '700' : '500',
                            },
                          ]}
                        >
                          {sTheme?.code || sub.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.text }]}>Termín</Text>
                <View style={styles.presetDaysRow}>
                  {[1, 2, 7, 14, 21, 30].map(days => (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: newDaysAhead === days }} key={days} onPress={() => setNewDaysAhead(days)}
                      style={[styles.presetDayChip, { backgroundColor: newDaysAhead === days ? '#2563EB' : theme.surface, borderColor: theme.border }]}>
                      <Text style={[styles.presetDayText, { color: newDaysAhead === days ? '#FFFFFF' : theme.text }]}>{days === 1 ? 'Zítra' : days < 5 ? `Za ${days} dny` : `Za ${days} dní`}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.text }]}>Priorita</Text>
                <View style={styles.presetDaysRow}>
                  {(['low', 'medium', 'high'] as const).map(priority => (
                    <Pressable accessibilityRole="button" key={priority} onPress={() => setNewPriority(priority)}
                      style={[styles.presetDayChip, { backgroundColor: newPriority === priority ? '#2563EB' : theme.surface, borderColor: theme.border }]}>
                      <Text style={[styles.presetDayText, { color: newPriority === priority ? '#FFFFFF' : theme.text }]}>{priority === 'high' ? 'Vysoká' : priority === 'medium' ? 'Střední' : 'Nízká'}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.text }]}>Poznámka</Text>
                <TextInput accessibilityLabel="Poznámka" multiline value={newNotes} onChangeText={setNewNotes} placeholder="Volitelná poznámka" placeholderTextColor={theme.muted}
                  style={[styles.textInput, { minHeight: 88, textAlignVertical: 'top', color: theme.text, borderColor: theme.border }]} />
              </View>
              <Pressable accessibilityRole="button" onPress={handleCreateTask} style={[styles.submitBtn, { backgroundColor: '#2563EB' }]}>
                <Text style={styles.submitBtnText}>{editingTaskId ? 'Uložit změny' : 'Přidat úkol'}</Text>
              </Pressable>
            </ScrollView>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    gap: 12,
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  headerGroup: {
    minWidth: 0,
    flexShrink: 1,
    gap: 2,
  },
  headerEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#38BDF8',
    letterSpacing: 1.2,
  },
  headerTitle: {
    fontSize: isIOS ? 34 : 30,
    fontWeight: isIOS ? '800' : '700',
    color: '#FFFFFF',
    letterSpacing: isIOS ? -0.5 : 0,
  },
  iconActionBtn: {
    height: 38,
    width: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  filterToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  segmentedGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  segmentBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  segmentBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  scopeToggleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  scopeToggleText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  overviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.medium,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  overviewInfo: {
    minWidth: 0,
    flex: 1,
    gap: 8,
  },
  overviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  overviewTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  overviewPercentBadge: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: isIOS ? 10 : 8,
    borderRadius: radius.medium,
    borderWidth: 1,
    marginTop: 2,
  },
  searchInput: {
    minHeight: 28,
    minWidth: 0,
    flex: 1,
    fontSize: 13.5,
    padding: 0,
  },
  filterRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  filterChip: {
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  subjectFilterScroll: {
    marginTop: 4,
    marginBottom: 2,
  },
  subjectFilterContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  subjectFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  subjectFilterDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  subjectFilterChipText: {
    fontSize: 12,
    maxWidth: 160,
  },
  subjectFilterCount: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  subjectFilterCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  notifInfoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.medium,
    borderWidth: 1,
    marginTop: 4,
  },
  notifInfoText: {
    fontSize: 12,
    flex: 1,
    lineHeight: 16,
  },
  taskList: {
    gap: 10,
    marginTop: 4,
    marginBottom: 20,
  },
  desktopTasksGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: radius.medium,
    padding: 14,
    borderWidth: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
    gap: 12,
  },
  desktopTaskCard: {
    width: '48.8%',
    flexGrow: 1,
    minWidth: 320,
  },
  checkCircle: {
    flexShrink: 0,
    height: 32,
    width: 32,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkCircleDone: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  taskContent: {
    minWidth: 0,
    flex: 1,
    gap: 6,
  },
  taskTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  taskTitle: {
    fontSize: 15,
    fontWeight: isIOS ? '700' : '600',
    lineHeight: 20,
  },
  taskTitleDone: {
    textDecorationLine: 'line-through',
  },
  taskNotesText: {
    fontSize: 12,
    lineHeight: 16,
  },
  taskMetaRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  subjectBadge: {
    maxWidth: '100%',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  subjectBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  distanceExamBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  distanceExamBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  priorityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  priorityText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dateTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 11.5,
  },
  daysLeftBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  daysLeftText: {
    fontSize: 10.5,
  },
  notifBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  notifBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  trashBtn: {
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 44,
    minWidth: 44,
    padding: 6,
    marginTop: 1,
  },
  emptyStateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    borderRadius: radius.medium,
    borderWidth: 1,
    gap: 10,
    marginTop: 10,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 260,
  },

  // Modal styles
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: isIOS ? 38 : 24,
    maxHeight: '85%',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalHeader: {
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    flexShrink: 1,
    fontSize: 20,
    fontWeight: isIOS ? '800' : '700',
  },
  modalSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  closeModalBtn: {
    flexShrink: 0,
    borderRadius: 22,
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalForm: {
    gap: 16,
    paddingBottom: 16,
  },
  inputGroup: {
    gap: 7,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  textInput: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.medium,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  textInputArea: {
    borderWidth: 1,
    borderRadius: radius.medium,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
    minHeight: 70,
  },
  chipRow: {
    gap: 8,
    paddingVertical: 2,
  },
  subjectChip: {
    justifyContent: 'center',
    minHeight: 44,
    maxWidth: 280,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  subjectChipText: {
    flexShrink: 1,
    fontSize: 12,
  },
  prioritySegmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  prioritySegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.medium,
  },
  prioritySegmentText: {
    fontSize: 12,
  },
  presetDaysRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetDayChip: {
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  presetDayText: {
    fontSize: 12,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radius.medium,
    marginTop: 8,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
