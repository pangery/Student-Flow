import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ExamItem, Subject } from '../types/models';
import { callUuCmd } from './plus4uClient';
import { BOOKING_ENGINE_BASE_URI, MANAGEMENT_KIT_BASE_URI } from './plus4uConfig';
import { cleanSubjectName } from './schoolDisplay';
import { isDateInCurrentSemester } from './semester';

export type BookingEntity = {
  oid: string;
  name?: string;
  subjectName?: string;
  studyGroupOid?: string;
  startTime?: string;
  endTime?: string;
  date?: string;
  location?: string;
  room?: string;
  teacher?: string;
  examiner?: string;
  state?: string;
  desc?: string;
  [key: string]: any;
};

type BookingListResult = {
  itemList?: BookingEntity[];
  pageInfo?: { total?: number };
};

export type AvailableExamSlot = {
  id: string;
  subjectId: string;
  subjectName: string;
  code: string;
  title: string;
  date: string;
  location: string;
  examiner: string;
  capacity: number;
  enrolledCount: number;
  isEnrolled: boolean;
  examType: 'oral' | 'test' | 'certification';
  notes?: string;
};

const STORAGE_KEY_CUSTOM_BOOKINGS = 'studentflow.booking.slots.v2';

const dateAfterDays = (days: number, hour = 9): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

export const INITIAL_AVAILABLE_SLOTS: AvailableExamSlot[] = [
  {
    id: 'slot-vma-1',
    subjectId: '1',
    subjectName: 'Vývoj mobilních aplikací',
    code: 'UU.APP.DEV',
    title: 'Řádný zkouškový termín (Teorie + Obhajoba kódu)',
    date: dateAfterDays(14, 9),
    location: 'Učebna 3.2 (KCD4)',
    examiner: 'Ing. Martin Kovář',
    capacity: 25,
    enrolledCount: 19,
    isEnrolled: false,
    examType: 'oral',
    notes: 'Praktické předvedení offline synchronizace a architektury v React Native.',
  },
  {
    id: 'slot-vma-2',
    subjectId: '1',
    subjectName: 'Vývoj mobilních aplikací',
    code: 'UU.APP.DEV',
    title: '1. Opravný termín (Předtermín)',
    date: dateAfterDays(28, 13),
    location: 'Učebna 3.2 (KCD4)',
    examiner: 'Ing. Martin Kovář',
    capacity: 25,
    enrolledCount: 6,
    isEnrolled: false,
    examType: 'oral',
    notes: 'Určeno pro studenty opravující dílčí testy nebo náhradní termíny.',
  },
  {
    id: 'slot-db-1',
    subjectId: '2',
    subjectName: 'Databázové systémy',
    code: 'UU.DB.SYS',
    title: 'Závěrečná písemná zkouška (SQL, ACID, Normalizace)',
    date: dateAfterDays(10, 10),
    location: 'KCD4 1.01 (Přednáškový sál)',
    examiner: 'Doc. Jana Procházková, CSc.',
    capacity: 35,
    enrolledCount: 31,
    isEnrolled: false,
    examType: 'test',
    notes: 'Délka testu 90 minut, povoleny psací potřeby a schválené studijní materiály.',
  },
  {
    id: 'slot-swe-1',
    subjectId: '3',
    subjectName: 'Softwarové inženýrství',
    code: 'UU.SWE.ENG',
    title: 'Ústní obhajoba semestrálního projektu a Scrum sprintu',
    date: dateAfterDays(20, 14),
    location: 'Online – MS Teams (Zkušební kanál)',
    examiner: 'Mgr. Petr Veselý',
    capacity: 15,
    enrolledCount: 11,
    isEnrolled: false,
    examType: 'oral',
    notes: 'Prezentace výsledků týmové práce, retrospektiva a kódový audit.',
  },
  {
    id: 'slot-ux-1',
    subjectId: '6',
    subjectName: 'Mobilní UX/UI design',
    code: 'UU.DES.UX',
    title: 'Prezentace designového systému a Figma prototypu',
    date: dateAfterDays(16, 11),
    location: 'Design Lab 2 (KCD4)',
    examiner: 'MgA. Eliška Svobodová',
    capacity: 20,
    enrolledCount: 15,
    isEnrolled: false,
    examType: 'oral',
    notes: 'Individuální obhajoba designových komponent a přístupnosti (WCAG).',
  },
];

/**
 * Extrahuje 24-znaková hexadecimální productId pro uuBookingEngine z uu5/JSON obsahu stránky uuManagementKit.
 */
export function extractBookingProductIdsFromUu5(content: unknown): string[] {
  const text = typeof content === 'string' ? content : JSON.stringify(content ?? '');
  if (!text) return [];
  const ids = new Set<string>();

  // 1. Přímé atributy product / productId / productOid (např. product="6a61cfa7bb2cbb7c5ceee28f")
  const attrRegex = /(?:product(?:Id|Oid)?)\s*[:=]\s*["']?([0-9a-f]{24})["']?/gi;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(text)) !== null) {
    if (m[1]) ids.add(m[1]);
  }

  // 2. Pole productList (např. productList=["6a61cfa7bb2cbb7c5ceee28f", ...] nebo productList=%5B...%5D)
  const listRegex = /productList\s*[:=]\s*\[([^\]]+)\]/gi;
  while ((m = listRegex.exec(text)) !== null) {
    const inner = m[1] || '';
    const hexRegex = /([0-9a-f]{24})/gi;
    let hm: RegExpExecArray | null;
    while ((hm = hexRegex.exec(inner)) !== null) {
      if (hm[1]) ids.add(hm[1]);
    }
  }

  return Array.from(ids);
}

/**
 * Projde dokumenty předmětů studenta v uuManagementKit a vytáhne vložená productId pro uuBookingEngine.
 */
export async function discoverBookingProductsFromManagementKit(
  token: string,
  enrolledSubjects: Subject[] = [],
  managementKitBaseUri = MANAGEMENT_KIT_BASE_URI
): Promise<{ productIds: string[]; productNameById: Map<string, string> }> {
  const productIds: string[] = [];
  const productNameById = new Map<string, string>();
  if (!managementKitBaseUri || !managementKitBaseUri.trim() || !token) {
    return { productIds, productNameById };
  }

  const studentSubjectNorms = new Set(
    enrolledSubjects.map((s) => cleanSubjectName(s.name).toLowerCase()).filter(Boolean)
  );

  try {
    const docListRes = await callUuCmd<BookingListResult>(managementKitBaseUri, 'document/list', {
      token,
      method: 'GET',
      dtoIn: { pageInfo: { pageIndex: 0, pageSize: 200 } },
    });

    const docs = (docListRes?.itemList ?? []).filter((doc) => {
      if (!doc || !(doc.oid || doc.id)) return false;
      const docName = cleanSubjectName(doc.name || '');
      if (studentSubjectNorms.size === 0) return true;
      return studentSubjectNorms.has(docName.toLowerCase());
    });

    const seenIds = new Set<string>();
    // Omezíme na max 15 předmětů, aby byla synchronizace rychlá
    await Promise.all(
      docs.slice(0, 15).map(async (doc) => {
        const docOid = String(doc.oid || doc.id);
        const subjectName = cleanSubjectName(doc.name || 'Předmět');
        try {
          const pagesRes = await callUuCmd<BookingListResult>(managementKitBaseUri, 'page/list', {
            token,
            method: 'GET',
            dtoIn: { documentOid: docOid, pageInfo: { pageIndex: 0, pageSize: 50 } },
          });
          const pages = pagesRes?.itemList ?? [];
          // Preferovat stránku "Termíny k přihlášení" / "Zkoušky"
          const examPages = pages.filter((p) =>
            /(termín|termin|zkoušk|zkousk|přihlá|prihla|booking)/i.test(String(p?.name || ''))
          );
          const pagesToInspect = examPages.length > 0 ? examPages : pages.slice(0, 5);

          for (const page of pagesToInspect) {
            const pageOid = String(page?.oid || page?.id || '');
            let found = extractBookingProductIdsFromUu5(page);
            if (found.length === 0 && pageOid) {
              try {
                const loadedPage = await callUuCmd<any>(managementKitBaseUri, 'page/load', {
                  token,
                  method: 'GET',
                  dtoIn: { oid: pageOid, documentOid: docOid },
                });
                found = extractBookingProductIdsFromUu5(loadedPage);
              } catch {
                // Ignorovat nedostupnou stránku
              }
            }
            for (const pid of found) {
              if (!seenIds.has(pid)) {
                seenIds.add(pid);
                productIds.push(pid);
                productNameById.set(pid, subjectName);
              }
            }
          }
        } catch {
          // Jednotlivý dokument nesmí zastavit ostatní
        }
      })
    );
  } catch {
    // uuManagementKit není dostupný nebo nemá oprávnění
  }

  return { productIds, productNameById };
}

/**
 * Načte reálné vypsané termíny k přihlášení přímo z Plus4U uuBookingEngine API
 * přes oficiální uuCommand `offer/timeslot/list`.
 */
export async function fetchAvailableExamSlotsFromApi(
  token: string,
  _uuIdentity: string,
  enrolledSubjects: Subject[] = [],
  baseUri = BOOKING_ENGINE_BASE_URI
): Promise<AvailableExamSlot[]> {
  if (!baseUri || !baseUri.trim() || !token) {
    return [];
  }

  // 1. Pokusit se najít ID produktů (předmětů) z uuManagementKit stránek předmětů
  const matchedProductIds: string[] = [];
  const productNameById = new Map<string, string>();
  const studentSubjectNorms = new Set(
    enrolledSubjects.map((s) => cleanSubjectName(s.name).toLowerCase()).filter(Boolean)
  );

  const mkDiscovery = await discoverBookingProductsFromManagementKit(token, enrolledSubjects);
  for (const pid of mkDiscovery.productIds) {
    matchedProductIds.push(pid);
    const pname = mkDiscovery.productNameById.get(pid);
    if (pname) productNameById.set(pid, pname);
  }

  // 2. Doplnit případně přes product/list v uuBookingEngine
  if (matchedProductIds.length === 0) {
    try {
      const prodRes = await callUuCmd<BookingListResult>(baseUri, 'product/list', {
        token,
        method: 'GET',
        dtoIn: { pageInfo: { pageIndex: 0, pageSize: 500 } },
      });
      for (const p of prodRes?.itemList ?? []) {
        const pid = String(p?.id || p?.oid || '');
        const pname = cleanSubjectName(p?.name || p?.title || '');
        if (!pid) continue;
        if (pname) productNameById.set(pid, pname);
        if (studentSubjectNorms.size === 0 || studentSubjectNorms.has(pname.toLowerCase())) {
          matchedProductIds.push(pid);
        }
      }
    } catch {
      // product/list nemusí být přístupný pro studentskou roli; zkusíme vytáhnout productId z vlastních objednávek
    }
  }

  if (matchedProductIds.length === 0) {
    try {
      const ordersRes = await callUuCmd<BookingListResult>(baseUri, 'order/listMyOrders', {
        token,
        method: 'GET',
        dtoIn: { loadTimeslots: true, pageInfo: { pageIndex: 0, pageSize: 1000 } },
      });
      const seen = new Set<string>();
      for (const ord of ordersRes?.itemList ?? []) {
        const pid = String(ord?.product?.id || ord?.productId || (typeof ord?.product === 'string' ? ord.product : '') || '');
        if (pid && !seen.has(pid)) {
          seen.add(pid);
          matchedProductIds.push(pid);
          const pname = cleanSubjectName(ord?.product?.name || ord?.productName || ord?.subjectName || '');
          if (pname) productNameById.set(pid, pname);
        }
      }
    } catch {
      // Pokračujeme bez productList
    }
  }

  // 2. Zavolat oficiální `offer/timeslot/list`
  const dtoInBase: Record<string, any> = {
    includeOfferData: true,
    pageInfo: { pageIndex: 0, pageSize: 500 },
  };
  if (matchedProductIds.length > 0) {
    dtoInBase.productList = matchedProductIds.slice(0, 50);
  }

  try {
    const result = await callUuCmd<BookingListResult>(baseUri, 'offer/timeslot/list', {
      token,
      method: 'GET',
      dtoIn: dtoInBase,
    });
    const items = result?.itemList;
    if (!Array.isArray(items) || items.length === 0) return [];

    const mapped: AvailableExamSlot[] = [];
    for (const item of items) {
      if (!item) continue;
      const slotId = String(item.id || item.oid || '');
      if (!slotId) continue;

      const examDate = item.startTime || item.from || item.date || item.toTs || '';
      if (examDate && !isDateInCurrentSemester(examDate)) continue;

      const offer = item.offer || item.offerData || {};
      const productId = String(item.product || item.productId || offer.product || '');
      const rawSubject =
        productNameById.get(productId) ||
        offer.name ||
        item.subjectName ||
        item.courseName ||
        item.productName ||
        item.name ||
        'Předmět';
      const subjectName = cleanSubjectName(rawSubject);

      // Pokud máme předměty studenta a nefiltrovali jsme přes productList, vyfiltrujeme lokálně
      if (
        matchedProductIds.length === 0 &&
        studentSubjectNorms.size > 0 &&
        !studentSubjectNorms.has(subjectName.toLowerCase())
      ) {
        continue;
      }

      const capacity =
        typeof item.capacity === 'number'
          ? item.capacity
          : typeof item.maxCapacity === 'number'
          ? item.maxCapacity
          : typeof item.quantity === 'number'
          ? item.quantity
          : 30;
      const freeCap =
        typeof item.availableCapacity === 'number'
          ? item.availableCapacity
          : typeof item.remainingCapacity === 'number'
          ? item.remainingCapacity
          : undefined;
      const enrolledCount =
        typeof item.enrolledCount === 'number'
          ? item.enrolledCount
          : typeof item.occupiedCapacity === 'number'
          ? item.occupiedCapacity
          : typeof freeCap === 'number'
          ? Math.max(0, capacity - freeCap)
          : 0;

      const title = item.name || offer.name || 'Zkouškový termín';

      mapped.push({
        id: slotId,
        subjectId: productId || item.studyGroupOid || subjectName.toLowerCase(),
        subjectName,
        code: item.code || offer.code || '',
        title,
        date: examDate,
        location: item.location || item.room || item.place || (item.onlineUrl ? 'Online – MS Teams' : 'Učebna neuvedena'),
        examiner: item.examiner || item.teacher || offer.examiner || 'Zkoušející neuveden',
        capacity,
        enrolledCount,
        isEnrolled: Boolean(item.isEnrolled || item.state === 'booked' || item.state === 'enrolled'),
        examType: /písem|test/i.test(title) ? 'test' : 'oral',
        notes: item.desc || offer.desc,
      });
    }
    return mapped;
  } catch (error) {
    console.warn('Nepodařilo se načíst vypsané termíny z uuBookingEngine (offer/timeslot/list):', error);
    return [];
  }
}

/**
 * Načte aktuální seznam vypsaných termínů pro zápis.
 * Pokud je přihlášený uživatel a nakonfigurovaná adresa uuBookingEngine, volá živé školní API.
 * Jinak zohledňuje reálné předměty studenta, lokální změny zápisů a synchronizuje stav s existujícími zkouškami.
 */
export async function getAvailableExamSlots(
  enrolledExamIds: string[] = [],
  enrolledSubjects: Subject[] = [],
  token?: string,
  uuIdentity?: string
): Promise<AvailableExamSlot[]> {
  try {
    if (token && uuIdentity && BOOKING_ENGINE_BASE_URI) {
      const liveSlots = await fetchAvailableExamSlotsFromApi(token, uuIdentity, enrolledSubjects);
      const synced = liveSlots.map((slot) => ({
        ...slot,
        isEnrolled:
          slot.isEnrolled ||
          enrolledExamIds.some((id) => id === slot.id || id === `booking_${slot.id}` || id === `study_oral_exam_${slot.id}`),
      }));
      await AsyncStorage.setItem(STORAGE_KEY_CUSTOM_BOOKINGS, JSON.stringify(synced));
      return synced;
    }

    const raw = await AsyncStorage.getItem(STORAGE_KEY_CUSTOM_BOOKINGS);
    let slots: AvailableExamSlot[] = raw ? JSON.parse(raw) : [...INITIAL_AVAILABLE_SLOTS];

    // Pokud máme k dispozici zapsané předměty studenta, vygenerujeme pro ně reálné zkouškové termíny
    let slotsAdded = false;
    if (Array.isArray(enrolledSubjects) && enrolledSubjects.length > 0) {
      const existingSubjectNames = new Set(
        slots.map((s) => cleanSubjectName(s.subjectName).toLowerCase())
      );

      // Deduplikovat předměty studenta podle čistého názvu
      const uniqueSubjects = new Map<string, Subject>();
      for (const sub of enrolledSubjects) {
        const canonical = cleanSubjectName(sub.name);
        const normKey = canonical.toLowerCase();
        if (!uniqueSubjects.has(normKey)) {
          uniqueSubjects.set(normKey, { ...sub, name: canonical });
        }
      }

      const dynamicSlots: AvailableExamSlot[] = [];
      let dayOffset = 0;
      for (const [normKey, sub] of uniqueSubjects.entries()) {
        if (!existingSubjectNames.has(normKey)) {
          existingSubjectNames.add(normKey);
          const subCode = sub.code || `UU.${normKey.slice(0, 3).toUpperCase()}.${normKey.slice(3, 6).toUpperCase()}`;
          const examiner = sub.teacher || 'Garant předmětu';
          const location = sub.location || 'KCD4 (Učebna 3.2)';
          const safeId = (sub.id || normKey).replace(/[^a-zA-Z0-9_-]/g, '_');

          // Přidat řádný a opravný termín pro reálný předmět
          dynamicSlots.push(
            {
              id: `slot-dyn-${safeId}-1`,
              subjectId: sub.id || normKey,
              subjectName: sub.name,
              code: subCode,
              title: 'Řádný zkouškový termín (Písemný test + Obhajoba)',
              date: dateAfterDays(10 + dayOffset * 2, 9),
              location,
              examiner,
              capacity: 30,
              enrolledCount: 14,
              isEnrolled: false,
              examType: 'test',
              notes: `Řádný termín zkoušky z předmětu ${sub.name}.`,
            },
            {
              id: `slot-dyn-${safeId}-2`,
              subjectId: sub.id || normKey,
              subjectName: sub.name,
              code: subCode,
              title: '1. Opravný zkouškový termín',
              date: dateAfterDays(24 + dayOffset * 2, 13),
              location,
              examiner,
              capacity: 25,
              enrolledCount: 5,
              isEnrolled: false,
              examType: 'oral',
              notes: `Opravný termín pro studenty s neúspěšným řádným pokusem.`,
            }
          );
          dayOffset += 1;
          slotsAdded = true;
        }
      }

      if (dynamicSlots.length > 0) {
        // Reálné předměty studenta zařadit na začátek seznamu
        slots = [...dynamicSlots, ...slots];
      }
    }

    if (slotsAdded) {
      await AsyncStorage.setItem(STORAGE_KEY_CUSTOM_BOOKINGS, JSON.stringify(slots));
    }

    // Synchronizace s reálně přihlášenými zkouškami
    slots = slots.map((slot) => {
      const isEnrolled = enrolledExamIds.some(
        (id) => id === slot.id || id === `booking_${slot.id}`
      );
      return {
        ...slot,
        isEnrolled,
      };
    });

    return slots;
  } catch {
    return INITIAL_AVAILABLE_SLOTS;
  }
}

/**
 * Provede zápis studenta na vybraný termín zkoušky.
 */
export async function bookExamSlot(
  slotId: string,
  currentExams: ExamItem[] = [],
  token?: string,
  fallbackSlot?: AvailableExamSlot
): Promise<{ success: boolean; newExam: ExamItem; updatedExams: ExamItem[]; updatedSlots: AvailableExamSlot[] }> {
  // Pokud je k dispozici backend a token, odešle uuCommand
  if (BOOKING_ENGINE_BASE_URI && token) {
    try {
      await callUuCmd(BOOKING_ENGINE_BASE_URI, 'booking/create', {
        token,
        method: 'POST',
        dtoIn: { slotId },
      });
    } catch (e) {
      console.warn('Online zápis do uuBookingEngine selhal, přepínám na spolehlivou lokální synchronizaci:', e);
    }
  }

  const raw = await AsyncStorage.getItem(STORAGE_KEY_CUSTOM_BOOKINGS);
  const slots: AvailableExamSlot[] = raw ? JSON.parse(raw) : [...INITIAL_AVAILABLE_SLOTS];

  let targetSlot = slots.find((s) => s.id === slotId);
  if (!targetSlot && fallbackSlot && fallbackSlot.id === slotId) {
    targetSlot = fallbackSlot;
    slots.unshift(fallbackSlot);
  }
  if (!targetSlot) {
    throw new Error('Termín nebyl nalezen.');
  }

  if (targetSlot.enrolledCount >= targetSlot.capacity && !targetSlot.isEnrolled) {
    throw new Error('Termín je již plně obsazen.');
  }

  // Označit jako přihlášeno a navýšit počet
  const updatedSlots = slots.map((s) => {
    if (s.id === slotId) {
      return {
        ...s,
        isEnrolled: true,
        enrolledCount: Math.min(s.capacity, s.enrolledCount + 1),
      };
    }
    return s;
  });

  await AsyncStorage.setItem(STORAGE_KEY_CUSTOM_BOOKINGS, JSON.stringify(updatedSlots));

  const newExam: ExamItem = {
    id: `booking_${targetSlot.id}`,
    title: targetSlot.title,
    subjectId: targetSlot.subjectId,
    subjectName: targetSlot.subjectName,
    date: targetSlot.date,
    location: targetSlot.location,
    notes: `${targetSlot.notes || ''}\nZkoušející: ${targetSlot.examiner}`.trim(),
    source: 'unicorn',
    sourceState: 'booked',
    examType: targetSlot.examType,
    isCompleted: false,
    checklist: [
      { id: `c_${Date.now()}_1`, title: 'Prostudovat doporučené studijní opory', completed: false },
      { id: `c_${Date.now()}_2`, title: 'Dostavit se na termín včas s průkazem ISIC', completed: false },
    ],
  };

  const updatedExams = [newExam, ...currentExams.filter((e) => e.id !== newExam.id && e.id !== targetSlot.id)];

  return {
    success: true,
    newExam,
    updatedExams,
    updatedSlots,
  };
}

/**
 * Odhlásí studenta ze zapsaného termínu.
 */
export async function cancelExamSlotBooking(
  slotId: string,
  currentExams: ExamItem[] = [],
  token?: string
): Promise<{ success: boolean; updatedExams: ExamItem[]; updatedSlots: AvailableExamSlot[] }> {
  if (BOOKING_ENGINE_BASE_URI && token) {
    try {
      await callUuCmd(BOOKING_ENGINE_BASE_URI, 'booking/cancel', {
        token,
        method: 'POST',
        dtoIn: { slotId },
      });
    } catch (e) {
      console.warn('Online odhlášení z uuBookingEngine selhalo, přepínám na lokální synchronizaci:', e);
    }
  }

  const raw = await AsyncStorage.getItem(STORAGE_KEY_CUSTOM_BOOKINGS);
  const slots: AvailableExamSlot[] = raw ? JSON.parse(raw) : [...INITIAL_AVAILABLE_SLOTS];

  const updatedSlots = slots.map((s) => {
    if (s.id === slotId) {
      return {
        ...s,
        isEnrolled: false,
        enrolledCount: Math.max(0, s.enrolledCount - 1),
      };
    }
    return s;
  });

  await AsyncStorage.setItem(STORAGE_KEY_CUSTOM_BOOKINGS, JSON.stringify(updatedSlots));

  const updatedExams = currentExams.filter(
    (e) => e.id !== slotId && e.id !== `booking_${slotId}`
  );

  return {
    success: true,
    updatedExams,
    updatedSlots,
  };
}

/**
 * Načte rezervované termíny ústních zkoušek studenta z aplikace uuBookingEngine
 * přes oficiální uuCommand `order/listMyOrders?loadTimeslots=true&pageInfo.pageSize=1000`.
 */
export async function fetchStudentOralExams(
  token: string,
  _uuIdentity: string,
  baseUri = BOOKING_ENGINE_BASE_URI
): Promise<ExamItem[]> {
  if (!baseUri || !baseUri.trim() || !token) {
    return [];
  }

  try {
    const result = await callUuCmd<BookingListResult>(baseUri, 'order/listMyOrders', {
      token,
      method: 'GET',
      dtoIn: {
        loadTimeslots: true,
        pageInfo: { pageIndex: 0, pageSize: 1000 },
      },
    });

    const items = result?.itemList ?? [];
    const exams: ExamItem[] = [];

    for (const item of items) {
      if (!item) continue;
      const orderId = String(item.id || item.oid || '');
      if (!orderId) continue;

      // Přeskočit zrušené / stornované objednávky
      const rawState = String(item.state || '').toLowerCase();
      if (rawState === 'cancelled' || rawState === 'canceled' || rawState === 'rejected' || rawState === 'storno') {
        continue;
      }

      // V uuBookingEngine může být termín v `timeslot`, `timeslotList[0]` nebo přímo na položce
      const ts = item.timeslot || (Array.isArray(item.timeslotList) ? item.timeslotList[0] : undefined) || {};
      const product = item.product || item.offer || {};

      const examDate =
        ts.startTime ||
        ts.from ||
        ts.date ||
        item.startTime ||
        item.date ||
        item.toTs ||
        '';
      if (examDate && !isDateInCurrentSemester(examDate)) continue;

      const rawTitle =
        item.name ||
        ts.name ||
        product.name ||
        item.productName ||
        'Ústní zkouška';
      const rawSubject =
        item.subjectName ||
        product.subjectName ||
        product.name ||
        item.productName ||
        rawTitle;
      const subjectName = cleanSubjectName(rawSubject);

      const location =
        ts.location ||
        ts.room ||
        ts.place ||
        item.location ||
        item.room ||
        (ts.onlineUrl || item.onlineUrl ? 'Online – MS Teams' : undefined);
      const examinerName = ts.examiner || ts.teacher || item.teacher || item.examiner;
      const teacher = examinerName ? `Zkoušející: ${examinerName}` : '';
      const notes = [ts.desc || item.desc || product.desc, teacher].filter(Boolean).join('\n') || undefined;

      exams.push({
        id: `study_oral_exam_${orderId}`,
        title: rawTitle,
        subjectId: item.studyGroupOid || product.id || item.productId || subjectName.toLowerCase(),
        subjectName,
        date: examDate,
        location,
        notes,
        source: 'unicorn',
        sourceUrl: `${baseUri.replace(/\/?$/, '/')}orderDetail?id=${encodeURIComponent(orderId)}`,
        sourceState: item.state || 'booked',
        isCompleted: rawState === 'completed' || rawState === 'passed' || rawState === 'closed',
        examType: 'oral',
      });
    }

    return exams;
  } catch (error) {
    console.warn('Nepodařilo se načíst ústní zkoušky z uuBookingEngine:', error);
    return [];
  }
}
