import { Alert, Platform, Share } from 'react-native';
import type { ExamItem, Subject } from '../types/models';
import { cleanSubjectName } from './schoolDisplay';

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function resolveSubjectDateRange(sub: Subject): { start: Date; end: Date } | null {
  let base: Date;
  if (sub.date && Number.isFinite(Date.parse(sub.date))) {
    base = new Date(sub.date);
  } else {
    // Pokud chybí konkrétní datum, napočítáme nejbližší výskyt podle weekday (2 = Po .. 6 = Pá)
    const now = new Date();
    const targetJsDay = Math.max(1, Math.min(5, (sub.weekday || 2) - 1));
    const diff = (targetJsDay - now.getDay() + 7) % 7;
    base = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  }

  const startHour = Math.floor((sub.startMinutes || 540) / 60);
  const startMin = (sub.startMinutes || 540) % 60;
  const endHour = Math.floor((sub.endMinutes || (sub.startMinutes || 540) + 90) / 60);
  const endMin = (sub.endMinutes || (sub.startMinutes || 540) + 90) % 60;

  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), startHour, startMin, 0);
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), endHour, endMin, 0);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;
  if (end <= start) end.setMinutes(start.getMinutes() + 90);
  return { start, end };
}

/**
 * Vygeneruje standardní RFC 5545 .ics kalendář ze studentova rozvrhu a zkoušek
 * (kompatibilní s Apple Kalendářem, Google Kalendářem i Outlookem).
 */
export function generateScheduleIcs(
  subjects: Subject[],
  exams: ExamItem[],
  now: Date = new Date()
): string {
  const dtStamp = formatIcsUtc(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//StudentFlow//Unicorn University//CS',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:StudentFlow – Rozvrh a zkoušky',
  ];

  // 1. Hodiny z rozvrhu
  for (const sub of subjects) {
    const range = resolveSubjectDateRange(sub);
    if (!range) continue;

    const uid = `subject-${(sub.id || cleanSubjectName(sub.name)).replace(/[^a-zA-Z0-9_-]/g, '_')}@studentflow.app`;
    const title = cleanSubjectName(sub.name);
    const descParts = [
      sub.code ? `Kód předmětu: ${sub.code}` : '',
      sub.teacher ? `Vyučující: ${sub.teacher}` : '',
      'Exportováno ze StudentFlow (Unicorn University)',
    ].filter(Boolean);

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatIcsUtc(range.start)}`,
      `DTEND:${formatIcsUtc(range.end)}`,
      `SUMMARY:${escapeIcsText(title)}`,
      ...(sub.location ? [`LOCATION:${escapeIcsText(sub.location)}`] : []),
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT15M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Za 15 min: ${title}${sub.location ? ` (${sub.location})` : ''}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  // 2. Zkoušky a testy
  for (const exam of exams) {
    if (!exam.date || !Number.isFinite(Date.parse(exam.date))) continue;
    const start = new Date(exam.date);
    const end = new Date(start.getTime() + 90 * 60 * 1000);
    const uid = `exam-${(exam.id || exam.title).replace(/[^a-zA-Z0-9_-]/g, '_')}@studentflow.app`;
    const summary = `Zkouška: ${cleanSubjectName(exam.subjectName)} – ${exam.title}`;
    const descParts = [
      exam.notes || '',
      'Exportováno ze StudentFlow (Unicorn University)',
    ].filter(Boolean);

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatIcsUtc(start)}`,
      `DTEND:${formatIcsUtc(end)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      ...(exam.location ? [`LOCATION:${escapeIcsText(exam.location)}`] : []),
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Zítra zkouška: ${cleanSubjectName(exam.subjectName)}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/**
 * Spustí export .ics souboru na Webu/Electronu (přímé stažení) nebo sdílení na iOS/Androidu.
 */
export async function exportIcsCalendar(
  subjects: Subject[],
  exams: ExamItem[],
  filename = 'studentflow-rozvrh.ics'
): Promise<boolean> {
  if (subjects.length === 0 && exams.length === 0) {
    Alert.alert('Žádná data k exportu', 'Nejprve synchronizuj rozvrh nebo zkoušky ze školního účtu.');
    return false;
  }

  const icsContent = generateScheduleIcs(subjects, exams);

  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch {
      Alert.alert('Chyba exportu', 'Soubor kalendáře se nepodařilo stáhnout.');
      return false;
    }
  }

  try {
    await Share.share({
      title: 'StudentFlow – Kalendář (.ics)',
      message: icsContent,
    });
    return true;
  } catch {
    return false;
  }
}
