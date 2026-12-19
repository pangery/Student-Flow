import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { exportIcsCalendar } from '../services/icsExport';
import { loadSubjectNote, saveSubjectNote } from '../services/preferences';
import { cleanSubjectName, deadlineLabel, isPureTask, isRealExamOrTest } from '../services/schoolDisplay';
import { useAppTheme } from '../theme/theme';
import type { ExamItem, Subject, TaskItem } from '../types/models';

type Props = {
  visible: boolean;
  subjectName: string | null;
  subjects: Subject[];
  tasks: TaskItem[];
  exams: ExamItem[];
  onClose: () => void;
  onToggleTask: (id: string) => void;
  onJumpToTasks?: (subjectName: string) => void;
  onJumpToTextbooks?: () => void;
};

function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function SubjectHubModal({
  visible,
  subjectName,
  subjects,
  tasks,
  exams,
  onClose,
  onToggleTask,
  onJumpToTasks,
  onJumpToTextbooks,
}: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const insets = useSafeAreaInsets();

  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  const canonical = useMemo(() => (subjectName ? cleanSubjectName(subjectName) : ''), [subjectName]);
  const normKey = canonical.toLowerCase();

  useEffect(() => {
    if (!visible || !normKey) return;
    setNoteSaved(false);
    loadSubjectNote(normKey).then(setNote);
  }, [visible, normKey]);

  const matchingSubjects = useMemo(() => {
    if (!normKey) return [];
    return subjects.filter((s) => cleanSubjectName(s.name).toLowerCase() === normKey);
  }, [subjects, normKey]);

  const matchingTasks = useMemo(() => {
    if (!normKey) return [];
    return tasks
      .filter(isPureTask)
      .filter((t) => cleanSubjectName(t.subjectName || '').toLowerCase() === normKey)
      .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted));
  }, [tasks, normKey]);

  const matchingExams = useMemo(() => {
    if (!normKey) return [];
    return exams
      .filter(isRealExamOrTest)
      .filter((e) => cleanSubjectName(e.subjectName || '').toLowerCase() === normKey)
      .sort((a, b) => (Date.parse(a.date || '') || Infinity) - (Date.parse(b.date || '') || Infinity));
  }, [exams, normKey]);

  if (!visible || !subjectName) return null;

  const primarySubject = matchingSubjects[0];
  const doneTasks = matchingTasks.filter((t) => t.isCompleted).length;
  const taskProgress = matchingTasks.length ? Math.round((doneTasks / matchingTasks.length) * 100) : 100;

  const handleSaveNote = async () => {
    await saveSubjectNote(normKey, note);
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1800);
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.borderBright,
              paddingBottom: Math.max(insets.bottom + 12, 20),
            },
          ]}
        >
          {/* Gradient Header */}
          <LinearGradient
            colors={isDark ? ['#0F2952', '#1E3A8A'] : ['#1D4ED8', '#2563EB']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.header}
          >
            <View style={styles.headerTopRow}>
              <View style={styles.codePill}>
                <Ionicons name="school" size={13} color="#BFDBFE" />
                <Text style={styles.codePillText}>
                  {primarySubject?.code || 'HUB PŘEDMĚTU'}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
            </View>

            <Text style={styles.title} numberOfLines={2}>
              {canonical}
            </Text>

            {(primarySubject?.teacher || primarySubject?.location) && (
              <View style={styles.metaRow}>
                {primarySubject?.teacher && (
                  <View style={styles.metaChip}>
                    <Ionicons name="person-outline" size={13} color="#DBEAFE" />
                    <Text style={styles.metaText} numberOfLines={1}>
                      {primarySubject.teacher}
                    </Text>
                  </View>
                )}
                {primarySubject?.location && (
                  <View style={styles.metaChip}>
                    <Ionicons name="location-outline" size={13} color="#DBEAFE" />
                    <Text style={styles.metaText} numberOfLines={1}>
                      {primarySubject.location}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Quick KPI strip */}
            <View style={styles.kpiRow}>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiVal}>{matchingTasks.length - doneTasks}</Text>
                <Text style={styles.kpiLbl}>Aktivní úkoly</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiVal}>{matchingExams.length}</Text>
                <Text style={styles.kpiLbl}>Zkoušky / testy</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiVal}>{taskProgress}%</Text>
                <Text style={styles.kpiLbl}>Splněno</Text>
              </View>
            </View>
          </LinearGradient>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            {/* Quick Actions */}
            <View style={styles.actionsRow}>
              {onJumpToTasks && (
                <Pressable
                  onPress={() => {
                    onClose();
                    onJumpToTasks(canonical);
                  }}
                  style={[styles.actionPill, { backgroundColor: isDark ? 'rgba(59,130,246,0.16)' : '#EFF6FF', borderColor: isDark ? 'rgba(59,130,246,0.3)' : '#BFDBFE' }]}
                >
                  <Ionicons name="checkmark-circle-outline" size={15} color={theme.blue} />
                  <Text style={[styles.actionPillText, { color: theme.blue }]}>Úkoly</Text>
                </Pressable>
              )}
              {onJumpToTextbooks && (
                <Pressable
                  onPress={() => {
                    onClose();
                    onJumpToTextbooks();
                  }}
                  style={[styles.actionPill, { backgroundColor: isDark ? 'rgba(139,92,246,0.16)' : '#F5F3FF', borderColor: isDark ? 'rgba(139,92,246,0.3)' : '#DDD6FE' }]}
                >
                  <Ionicons name="book-outline" size={15} color={theme.violet} />
                  <Text style={[styles.actionPillText, { color: theme.violet }]}>Skripta</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => exportIcsCalendar(matchingSubjects, matchingExams, `${normKey.replace(/\s+/g, '-')}.ics`)}
                style={[styles.actionPill, { backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5', borderColor: isDark ? 'rgba(16,185,129,0.3)' : '#A7F3D0' }]}
              >
                <Ionicons name="calendar-outline" size={15} color={theme.success} />
                <Text style={[styles.actionPillText, { color: theme.success }]}>Export .ics</Text>
              </Pressable>
            </View>

            {/* Nejbližší výuka */}
            {matchingSubjects.length > 0 && (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.secondary }]}>ROZVRH PŘEDMĚTU</Text>
                {matchingSubjects.slice(0, 3).map((sub) => (
                  <View
                    key={sub.id}
                    style={[styles.itemCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                  >
                    <Ionicons name="time-outline" size={17} color={theme.cyan} />
                    <View style={styles.itemTextWrap}>
                      <Text style={[styles.itemTitle, { color: theme.text }]}>
                        {sub.date ? deadlineLabel(sub.date) : `Den ${sub.weekday}`} · {formatTime(sub.startMinutes)}–{formatTime(sub.endMinutes)}
                      </Text>
                      {sub.location && (
                        <Text style={[styles.itemSub, { color: theme.secondary }]}>{sub.location}</Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Úkoly */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.secondary }]}>
                ÚKOLY ({matchingTasks.length})
              </Text>
              {matchingTasks.length === 0 ? (
                <Text style={[styles.emptyText, { color: theme.muted }]}>
                  K tomuto předmětu zatím nejsou žádné aktivní úkoly.
                </Text>
              ) : (
                matchingTasks.slice(0, 5).map((task) => (
                  <Pressable
                    key={task.id}
                    onPress={() => onToggleTask(task.id)}
                    style={[styles.itemCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                  >
                    <Ionicons
                      name={task.isCompleted ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={task.isCompleted ? theme.success : theme.secondary}
                    />
                    <View style={styles.itemTextWrap}>
                      <Text
                        style={[
                          styles.itemTitle,
                          { color: theme.text },
                          task.isCompleted && { textDecorationLine: 'line-through', opacity: 0.55 },
                        ]}
                        numberOfLines={1}
                      >
                        {task.title}
                      </Text>
                      <Text style={[styles.itemSub, { color: theme.secondary }]}>
                        Termín: {deadlineLabel(task.dueDate)}
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </View>

            {/* Zkoušky a testy */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.secondary }]}>
                ZKOUŠKY A TESTY ({matchingExams.length})
              </Text>
              {matchingExams.length === 0 ? (
                <Text style={[styles.emptyText, { color: theme.muted }]}>
                  Zatím nejsou vypsané žádné testy k tomuto předmětu.
                </Text>
              ) : (
                matchingExams.slice(0, 4).map((exam) => (
                  <View
                    key={exam.id}
                    style={[styles.itemCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                  >
                    <Ionicons name="ribbon-outline" size={18} color={theme.warning} />
                    <View style={styles.itemTextWrap}>
                      <Text style={[styles.itemTitle, { color: theme.text }]} numberOfLines={1}>
                        {exam.title}
                      </Text>
                      <Text style={[styles.itemSub, { color: theme.secondary }]}>
                        {deadlineLabel(exam.date)}{exam.location ? ` · ${exam.location}` : ''}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            {/* Osobní poznámky */}
            <View style={styles.section}>
              <View style={styles.noteHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.secondary }]}>MOJE POZNÁMKY</Text>
                <Pressable onPress={handleSaveNote}>
                  <Text style={[styles.saveNoteBtn, { color: noteSaved ? theme.success : theme.blue }]}>
                    {noteSaved ? '✓ Uloženo' : 'Uložit'}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                onBlur={handleSaveNote}
                multiline
                placeholder="Poznámky ke zkoušce, požadavky zápočtu, odkazy..."
                placeholderTextColor={theme.muted}
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.borderBright,
                    color: theme.text,
                  },
                ]}
              />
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
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    padding: 20,
    gap: 12,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  codePillText: {
    color: '#E0F2FE',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  metaText: {
    color: '#EFF6FF',
    fontSize: 12,
    fontWeight: '600',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  kpiBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  kpiVal: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  kpiLbl: {
    color: '#DBEAFE',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 18,
    gap: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  itemTextWrap: {
    flex: 1,
    gap: 2,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemSub: {
    fontSize: 12,
  },
  emptyText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  noteHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  saveNoteBtn: {
    fontSize: 12,
    fontWeight: '700',
  },
  noteInput: {
    minHeight: 84,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
  },
});
