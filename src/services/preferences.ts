import AsyncStorage from '@react-native-async-storage/async-storage';

export type AppPreferences = {
  notifyBeforeClass: boolean;
  notifyBeforeClassMinutes: number;
  notifyBeforeTask: boolean;
  notifyBeforeTaskHours: number;
  morningDigestEnabled: boolean;
  examReminderEnabled: boolean;
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  notifyBeforeClass: true,
  notifyBeforeClassMinutes: 15,
  notifyBeforeTask: true,
  notifyBeforeTaskHours: 24,
  morningDigestEnabled: true,
  examReminderEnabled: true,
};

const PREFS_KEY = 'studentflow.preferences.v1';
const SUBJECT_NOTE_PREFIX = 'studentflow.subject.note.v1.';

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

export async function loadSubjectNote(subjectKey: string): Promise<string> {
  try {
    const key = SUBJECT_NOTE_PREFIX + subjectKey.toLowerCase().trim();
    return (await AsyncStorage.getItem(key)) ?? '';
  } catch {
    return '';
  }
}

export async function saveSubjectNote(subjectKey: string, note: string): Promise<void> {
  try {
    const key = SUBJECT_NOTE_PREFIX + subjectKey.toLowerCase().trim();
    if (!note.trim()) {
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, note);
    }
  } catch {}
}

export async function getOfflineCacheSummary(): Promise<{ keyCount: number; approxKb: number }> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const sfKeys = keys.filter((k) => k.startsWith('studentflow.'));
    if (sfKeys.length === 0) return { keyCount: 0, approxKb: 0 };
    const entries = await AsyncStorage.multiGet(sfKeys);
    let totalBytes = 0;
    for (const [, val] of entries) {
      if (val) totalBytes += val.length * 2;
    }
    return {
      keyCount: sfKeys.length,
      approxKb: Math.max(1, Math.round(totalBytes / 1024)),
    };
  } catch {
    return { keyCount: 0, approxKb: 0 };
  }
}

export async function clearTextbookAndBookingCache(): Promise<number> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const targetKeys = keys.filter(
      (k) =>
        k.startsWith('studentflow.textbooks.') ||
        k.startsWith('studentflow.booking.') ||
        k.startsWith('studentflow.custombooks.')
    );
    if (targetKeys.length > 0) {
      await AsyncStorage.multiRemove(targetKeys);
    }
    return targetKeys.length;
  } catch {
    return 0;
  }
}
