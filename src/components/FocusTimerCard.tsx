import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../theme/theme';

type TimerPhase = 'focus' | 'break';

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

type Props = {
  subjectLabel?: string;
};

export function FocusTimerCard({ subjectLabel }: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;

  const [phase, setPhase] = useState<TimerPhase>('focus');
  const [secondsLeft, setSecondsLeft] = useState(FOCUS_SECONDS);
  const [running, setRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(0);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (phase === 'focus') {
            setCompletedSessions((c) => c + 1);
            setPhase('break');
            return BREAK_SECONDS;
          } else {
            setPhase('focus');
            return FOCUS_SECONDS;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, phase]);

  const total = phase === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
  const progressPct = Math.round(((total - secondsLeft) / total) * 100);
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const timeText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const switchPhase = (nextPhase: TimerPhase) => {
    setRunning(false);
    setPhase(nextPhase);
    setSecondsLeft(nextPhase === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS);
  };

  const resetTimer = () => {
    setRunning(false);
    setSecondsLeft(phase === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS);
  };

  return (
    <LinearGradient
      colors={
        phase === 'focus'
          ? isDark
            ? ['#0F2042', '#172554']
            : ['#EFF6FF', '#DBEAFE']
          : isDark
          ? ['#064E3B', '#065F46']
          : ['#ECFDF5', '#D1FAE5']
      }
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.card,
        {
          borderColor:
            phase === 'focus'
              ? isDark
                ? 'rgba(56,189,248,0.28)'
                : '#BFDBFE'
              : isDark
              ? 'rgba(16,185,129,0.35)'
              : '#A7F3D0',
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          <Ionicons
            name={phase === 'focus' ? 'flame' : 'cafe'}
            size={16}
            color={phase === 'focus' ? (isDark ? '#38BDF8' : '#2563EB') : '#10B981'}
          />
          <Text style={[styles.title, { color: theme.text }]}>
            Focus režim{subjectLabel ? ` · ${subjectLabel}` : ''}
          </Text>
        </View>
        <View style={styles.phaseToggle}>
          <Pressable
            onPress={() => switchPhase('focus')}
            style={[
              styles.phaseChip,
              phase === 'focus' && { backgroundColor: isDark ? '#2563EB' : '#1D4ED8' },
            ]}
          >
            <Text style={[styles.phaseChipText, { color: phase === 'focus' ? '#FFFFFF' : theme.secondary }]}>
              25m učení
            </Text>
          </Pressable>
          <Pressable
            onPress={() => switchPhase('break')}
            style={[
              styles.phaseChip,
              phase === 'break' && { backgroundColor: '#10B981' },
            ]}
          >
            <Text style={[styles.phaseChipText, { color: phase === 'break' ? '#FFFFFF' : theme.secondary }]}>
              5m pauza
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.centerRow}>
        <Text style={[styles.clock, { color: theme.text }]}>{timeText}</Text>
        <View style={styles.controls}>
          <Pressable
            onPress={() => setRunning((r) => !r)}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: phase === 'focus' ? '#2563EB' : '#10B981',
              },
              pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons name={running ? 'pause' : 'play'} size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>{running ? 'Pauza' : 'Start'}</Text>
          </Pressable>

          <Pressable
            onPress={resetTimer}
            style={[
              styles.resetBtn,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
              },
            ]}
          >
            <Ionicons name="refresh" size={16} color={theme.text} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.barTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)' }]}>
        <View
          style={[
            styles.barFill,
            {
              width: `${progressPct}%`,
              backgroundColor: phase === 'focus' ? '#38BDF8' : '#10B981',
            },
          ]}
        />
      </View>

      {completedSessions > 0 && (
        <Text style={[styles.sessionsNote, { color: theme.secondary }]}>
          Dokončené bloky dnes: {completedSessions} × 25 min
        </Text>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
  },
  phaseToggle: {
    flexDirection: 'row',
    gap: 4,
  },
  phaseChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  phaseChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  clock: {
    fontSize: 34,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  resetBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTrack: {
    height: 5,
    borderRadius: 99,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 99,
  },
  sessionsNote: {
    fontSize: 11,
    fontWeight: '600',
  },
});
