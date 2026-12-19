import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Screen } from '../components/Screen';
import { TextbookReaderModal } from '../components/TextbookReaderModal';
import { bookKitService, KNOWN_UNICORN_BOOKS, extractAllBookUrls } from '../services/bookKitService';
import { cleanSubjectName } from '../services/schoolDisplay';
import { sampleTextbooks } from '../services/sampleTextbooks';
import { textbookService } from '../services/textbookService';
import { isIOS, useResponsiveLayout } from '../theme/platform';
import { colors, getSubjectThemes, radius, useAppTheme } from '../theme/theme';
import type { CachedTextbookMeta, Textbook } from '../types/models';

type FilterType = 'all' | 'enrolled' | 'cached' | 'available';

type Props = {
  studentSubjects?: any[];
  studentIdentity?: string;
  sessionToken?: string;
  initialSelectedSubjectId?: string | null;
};

export function TextbooksScreen({
  studentSubjects = [],
  studentIdentity = 'default',
  sessionToken,
  initialSelectedSubjectId,
}: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const dynamicThemes = useMemo(() => getSubjectThemes(isDark), [isDark]);
  const { isTwoColumn: isDesktop } = useResponsiveLayout();

  const [textbooks, setTextbooks] = useState<Textbook[]>([]);
  const [cachedMeta, setCachedMeta] = useState<Record<string, CachedTextbookMeta>>({});
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isAutoCaching, setIsAutoCaching] = useState(false);

  // Search and filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('all');

  // Active Reader Modal state
  const [readerVisible, setReaderVisible] = useState(false);
  const [activeBook, setActiveBook] = useState<Textbook | null>(null);
  const [readerFromCache, setReaderFromCache] = useState(false);
  const [readerCachedAt, setReaderCachedAt] = useState<string | undefined>(undefined);

  // Import from Unicorn uuBookKit modal
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importMode, setImportMode] = useState<'single' | 'batch'>('batch');
  const [importUrlOrAwid, setImportUrlOrAwid] = useState('');
  const [batchText, setBatchText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number; title: string } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const refreshData = async () => {
    const isOnline = await textbookService.getIsOnline();
    const meta = await textbookService.getCachedMeta(studentIdentity);
    const books = await textbookService.getAllTextbooks(studentSubjects, studentIdentity);
    setIsOfflineMode(!isOnline);
    setCachedMeta(meta);
    setTextbooks(books);
  };

  useEffect(() => {
    refreshData();
  }, [studentSubjects, studentIdentity]);

  useEffect(() => {
    if (initialSelectedSubjectId) {
      setSelectedSubjectId(initialSelectedSubjectId);
    }
  }, [initialSelectedSubjectId]);

  const handleToggleOfflineMode = async (offline: boolean) => {
    setIsOfflineMode(offline);
    await textbookService.setIsOnline(!offline);
  };

  const handleAutoCacheEnrolled = async () => {
    if (isOfflineMode) {
      Alert.alert(
        'Offline režim je zapnutý',
        'Pro automatické stažení nejdříve vypni offline režim.'
      );
      return;
    }
    setIsAutoCaching(true);
    try {
      // 1. Nejprve stáhneme a aktualizujeme reálné uuBookKit učebnice z Unicorn serveru s tokenem studenta
      const realSync = await bookKitService.syncAndCacheRealBooks(
        [],
        sessionToken,
        studentIdentity,
        studentSubjects,
        true
      );
      // 2. Poté zabezpečeně uložíme do offline cache všechny knihy zapsaných předmětů
      const res = await textbookService.runAutoCacheForEnrolledSubjects(studentSubjects, studentIdentity);
      await refreshData();
      Alert.alert(
        'Offline příprava dokončena',
        `Reálné uuBookKit knihy synchronizovány: ${realSync.synced} | Nově staženo: ${res.newlyCached} | Již uloženo: ${res.alreadyCached}`
      );
    } catch {
      Alert.alert('Chyba', 'Uložení učebnic se nezdařilo.');
    } finally {
      setIsAutoCaching(false);
    }
  };

  const handleDownload = async (book: Textbook) => {
    if (isOfflineMode) {
      Alert.alert(
        'Offline režim je zapnutý',
        'Pro stažení nové učebnice nejdříve vypni offline režim nahoře.'
      );
      return;
    }
    setDownloadingId(book.id);
    try {
      // Pokud jde o reálnou uuBookKit učebnici (uubook_<awid>), stáhneme z Plus4U všechny její reálné kapitoly
      if (book.id.startsWith('uubook_')) {
        const awid = book.id.replace(/^uubook_/, '');
        const freshBook = await bookKitService.fetchCompleteBook(awid, sessionToken);
        freshBook.subjectId = book.subjectId || freshBook.subjectId;
        freshBook.subjectName = book.subjectName || freshBook.subjectName;
        freshBook.code = book.code || freshBook.code;
        freshBook.isEnrolled = book.isEnrolled;
        await textbookService.saveImportedBook(freshBook, studentIdentity);
      } else {
        await textbookService.downloadForOffline(book.id, studentIdentity, studentSubjects);
      }
      await refreshData();
    } catch {
      // Pokud síťové obnovení uuBookKit selže, uložíme aktuální stav knihy do offline cache
      await textbookService.downloadForOffline(book.id, studentIdentity, studentSubjects);
      await refreshData();
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRemove = async (book: Textbook) => {
    Alert.alert(
      'Smazat staženou učebnici',
      `Chceš uvolnit místo v zařízení a smazat offline kopii knihy „${book.title}“?`,
      [
        { text: 'Zrušit', style: 'cancel' },
        {
          text: 'Smazat',
          style: 'destructive',
          onPress: async () => {
            await textbookService.removeFromCache(book.id, studentIdentity);
            await refreshData();
          },
        },
      ]
    );
  };

  const handleOpenReader = async (book: Textbook) => {
    let result = await textbookService.loadTextbookForReading(book.id, studentIdentity, studentSubjects);

    // Pokud jde o reálnou uuBookKit knihu, která ještě nemá plně stažené kapitoly, a jsme online, stáhneme ji a zacachujeme
    if (
      !isOfflineMode &&
      book.id.startsWith('uubook_') &&
      (!result || !result.fromCache || result.textbook.chapters.length <= 1)
    ) {
      setDownloadingId(book.id);
      try {
        const awid = book.id.replace(/^uubook_/, '');
        const freshBook = await bookKitService.fetchCompleteBook(awid, sessionToken);
        freshBook.subjectId = book.subjectId || freshBook.subjectId;
        freshBook.subjectName = book.subjectName || freshBook.subjectName;
        freshBook.code = book.code || freshBook.code;
        freshBook.isEnrolled = book.isEnrolled;
        await textbookService.saveImportedBook(freshBook, studentIdentity);
        await refreshData();
        result = await textbookService.loadTextbookForReading(book.id, studentIdentity, studentSubjects);
      } catch {
        // Fallback na již uloženou verzi v případě výpadku spojení
      } finally {
        setDownloadingId(null);
      }
    }

    if (!result) {
      Alert.alert(
        'Kniha není stažena',
        'Tuto učebnici zatím nemáš uloženou pro offline čtení. Vypni nahoře offline režim a stáhni si ji.'
      );
      return;
    }

    setActiveBook(result.textbook);
    setReaderFromCache(result.fromCache);
    setReaderCachedAt(result.cachedAt);
    setReaderVisible(true);
  };

  const handleImportBook = async (customUrl?: string) => {
    const target = customUrl || importUrlOrAwid;
    if (!target.trim()) {
      setImportError('Zadej prosím platnou adresu uuBookKit nebo kód AWID.');
      return;
    }
    setIsImporting(true);
    setImportError(null);
    setImportProgress(null);

    try {
      const book = await bookKitService.fetchCompleteBook(
        target.trim(),
        sessionToken,
        (done, total, title) => {
          setImportProgress({ done, total, title });
        }
      );

      // Přiřadit k zapsanému předmětu studenta pokud odpovídá
      const matchedSubject = studentSubjects.find(
        (s) =>
          s.name.toLowerCase().includes(book.title.toLowerCase()) ||
          book.title.toLowerCase().includes(s.name.toLowerCase()) ||
          (s.code && book.title.toLowerCase().includes(s.code.toLowerCase()))
      );
      if (matchedSubject) {
        book.subjectId = matchedSubject.id;
        book.subjectName = matchedSubject.name;
      }

      const saved = await textbookService.saveImportedBook(book, studentIdentity);
      if (saved) {
        await refreshData();
        setImportModalVisible(false);
        setImportUrlOrAwid('');
        setImportProgress(null);
        Alert.alert(
          'Učebnice z Unicornu uložena',
          `Kniha „${book.title}“ byla úspěšně stažena (${book.chapters.length} kapitol) a zabezpečeně uložena pro offline studium.`
        );
      } else {
        setImportError('Nepodařilo se uložit učebnici do lokální paměti.');
      }
    } catch (err: any) {
      setImportError(err.message || 'Nastala chyba při stahování knihy z Unicornu.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleBatchImport = async () => {
    const detected = extractAllBookUrls(batchText);
    if (detected.length === 0) {
      setImportError('V zadaném textu nebyly nalezeny žádné platné odkazy na uuBookKit ani kódy AWID.');
      return;
    }

    setIsImporting(true);
    setImportError(null);
    setImportProgress({ done: 0, total: detected.length, title: 'Zahajuji stahování...' });

    try {
      const res = await bookKitService.batchImportBooks(
        detected.map((d) => d.baseUri),
        sessionToken,
        studentIdentity,
        studentSubjects,
        (currentIdx, total, title) => {
          setImportProgress({ done: currentIdx, total, title });
        }
      );

      await refreshData();
      setIsImporting(false);
      setImportModalVisible(false);
      setBatchText('');
      setImportProgress(null);

      Alert.alert(
        'Automatické načtení dokončeno',
        `Úspěšně staženo a offline uloženo: ${res.successful} z ${detected.length} učebnic.\n${
          res.titles.length > 0 ? res.titles.map((t) => `• ${t}`).join('\n') : ''
        }`
      );
    } catch (e: any) {
      setImportError(e.message || 'Nastala chyba při hromadném stahování.');
      setIsImporting(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).clipboard?.readText) {
        const text = await (navigator as any).clipboard.readText();
        if (text) {
          setBatchText(text);
          setImportError(null);
        }
      }
    } catch {
      // Prohlížeč může vyžadovat focus nebo explicitní oprávnění
    }
  };

  const { cachedCount, totalCachedKb, totalCachedMb, enrolledCount } = useMemo(() => {
    const cached = textbooks.filter((book) => Boolean(cachedMeta[book.id])).length;
    const kb = Object.values(cachedMeta).reduce((sum, item) => sum + item.sizeKb, 0);
    const mb = (kb / 1024).toFixed(1);
    const enrolled = textbooks.filter((b: any) => Boolean(b.isEnrolled)).length;
    return { cachedCount: cached, totalCachedKb: kb, totalCachedMb: mb, enrolledCount: enrolled };
  }, [textbooks, cachedMeta]);

  const handleDownloadSubjectAll = async (books: Textbook[]) => {
    if (isOfflineMode) {
      Alert.alert(
        'Offline režim je zapnutý',
        'Pro stažení materiálů předmětu nejdříve nahoře vypni offline režim.'
      );
      return;
    }
    const unCached = books.filter((b) => !cachedMeta[b.id]);
    if (unCached.length === 0) {
      Alert.alert('Vše staženo', 'Všechny materiály tohoto předmětu už máš v offline paměti.');
      return;
    }
    for (const b of unCached) {
      setDownloadingId(b.id);
      await textbookService.downloadForOffline(b.id, studentIdentity, studentSubjects);
    }
    setDownloadingId(null);
    await refreshData();
  };

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return textbooks
      .filter((b: any) => {
        const isCached = Boolean(cachedMeta[b.id]);
        if (activeFilter === 'enrolled') return Boolean(b.isEnrolled);
        if (activeFilter === 'cached') return isCached;
        if (activeFilter === 'available') return !isCached;
        return true;
      })
      .filter((b) => {
        if (!q) return true;
        return (
          b.title.toLowerCase().includes(q) ||
          b.code.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.subjectName.toLowerCase().includes(q)
        );
      });
  }, [textbooks, cachedMeta, activeFilter, searchQuery]);

  // Unique list of subjects for top filter pill tabs
  const subjectList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; code: string; isEnrolled: boolean; count: number }>();
    textbooks.forEach((book) => {
      const sId = book.subjectId || 'other';
      const existing = map.get(sId);
      if (existing) {
        existing.count += 1;
        if (book.isEnrolled) existing.isEnrolled = true;
      } else {
        const parsedCode = book.code ? book.code.split(/[\s-]+/)[0] : '';
        map.set(sId, {
          id: sId,
          name: book.subjectName || (sId === 'other' ? 'Knihovna & doplňková literatura' : sId),
          code: parsedCode || 'KNIHOVNA',
          isEnrolled: Boolean(book.isEnrolled),
          count: 1,
        });
      }
    });

    const list = Array.from(map.values());
    return list.sort((a, b) => {
      if (a.isEnrolled !== b.isEnrolled) return a.isEnrolled ? -1 : 1;
      return a.name.localeCompare(b.name, 'cs');
    });
  }, [textbooks]);

  // Grouped sections of filtered books
  const groupedSections = useMemo(() => {
    const targetBooks =
      selectedSubjectId === 'all'
        ? filteredBooks
        : filteredBooks.filter((b) => (b.subjectId || 'other') === selectedSubjectId);

    type SectionEntry = {
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      isEnrolled: boolean;
      books: Textbook[];
      cachedCount: number;
    };

    const map = new Map<string, SectionEntry>();

    targetBooks.forEach((book) => {
      const sId = book.subjectId || 'other';
      let entry = map.get(sId);
      if (!entry) {
        const parsedCode = book.code ? book.code.split(/[\s-]+/)[0] : '';
        const newEntry: SectionEntry = {
          subjectId: sId,
          subjectName: book.subjectName || (sId === 'other' ? 'Knihovna & doplňková literatura' : sId),
          subjectCode: parsedCode || 'KNIHOVNA',
          isEnrolled: Boolean(book.isEnrolled),
          books: [],
          cachedCount: 0,
        };
        map.set(sId, newEntry);
        entry = newEntry;
      }
      entry.books.push(book);
      if (cachedMeta[book.id]) {
        entry.cachedCount += 1;
      }
      if (book.isEnrolled) {
        entry.isEnrolled = true;
      }
    });

    const sections = Array.from(map.values());
    return sections.sort((a, b) => {
      if (a.isEnrolled !== b.isEnrolled) return a.isEnrolled ? -1 : 1;
      return a.subjectName.localeCompare(b.subjectName, 'cs');
    });
  }, [filteredBooks, selectedSubjectId, cachedMeta]);

  if (!textbooks.length) {
    return (
      <Screen>
        <View style={styles.header}>
          <Text style={[styles.headerEyebrow, { color: theme.secondary }]}>STUDIJNÍ MATERIÁLY</Text>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Učebnice</Text>
        </View>
        <View style={[styles.emptyStateCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="library-outline" size={36} color={theme.secondary} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Učebnice zatím nejsou dostupné</Text>
          <Text style={[styles.emptySub, { color: theme.secondary }]}>Školní knihovna zatím není připojená. Studijní materiály najdeš u svých předmětů na Unicornu.</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refreshData} refreshing={isAutoCaching}>
      {/* Clean Header with Offline Pill & Actions */}
      <View style={styles.headerRow}>
        <View style={styles.header}>
          <Text style={[styles.headerEyebrow, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
            STUDIJNÍ MATERIÁLY
          </Text>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Učebnice</Text>
        </View>

        <View style={styles.headerActionsRow}>
          <Pressable
            onPress={() => handleToggleOfflineMode(!isOfflineMode)}
            style={({ pressed }) => [
              styles.offlineTogglePill,
              {
                backgroundColor: isOfflineMode
                  ? isDark
                    ? 'rgba(245, 158, 11, 0.16)'
                    : '#FFFBEB'
                  : theme.surface,
                borderColor: isOfflineMode
                  ? isDark
                    ? 'rgba(245, 158, 11, 0.4)'
                    : '#FDE68A'
                  : theme.border,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons
              name={isOfflineMode ? 'airplane' : 'cloud-done-outline'}
              size={14}
              color={isOfflineMode ? '#F59E0B' : '#10B981'}
            />
            <Text
              style={[
                styles.offlineToggleText,
                {
                  color: isOfflineMode
                    ? isDark
                      ? '#FBBF24'
                      : '#B45309'
                    : theme.text,
                },
              ]}
            >
              {isOfflineMode ? 'Offline mód' : 'Online'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setImportModalVisible(true);
              setImportError(null);
              setImportProgress(null);
            }}
            style={({ pressed }) => [
              styles.importTopBtn,
              {
                backgroundColor: isDark ? '#2563EB' : '#0F172A',
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons name="cloud-download-outline" size={15} color="#FFFFFF" />
            <Text style={styles.importTopBtnText}>Import uuBookKit</Text>
          </Pressable>
        </View>
      </View>

      {/* Compact Storage & Quick Sync Strip */}
      <View
        style={[
          styles.storageCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={styles.storageLeft}>
          <Ionicons
            name="folder-open-outline"
            size={15}
            color={isDark ? '#38BDF8' : '#2563EB'}
          />
          <Text style={[styles.storageText, { color: theme.secondary }]}>
            V paměti:{' '}
            <Text style={{ fontWeight: '700', color: theme.text }}>
              {cachedCount}/{textbooks.length} knih
            </Text>{' '}
            ({totalCachedMb} MB)
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {enrolledCount > 0 && (
            <Pressable
              onPress={handleAutoCacheEnrolled}
              disabled={isAutoCaching}
              hitSlop={8}
              style={styles.clearBtn}
            >
              <Ionicons
                name="download-outline"
                size={13}
                color={isDark ? '#38BDF8' : '#2563EB'}
              />
              <Text
                style={[
                  styles.clearText,
                  { color: isDark ? '#38BDF8' : '#2563EB' },
                ]}
              >
                {isAutoCaching ? 'Stahuji...' : 'Stáhnout semestr'}
              </Text>
            </Pressable>
          )}

          {cachedCount > 0 && (
            <Pressable
              onPress={async () => {
                Alert.alert(
                  'Vymazat mezipaměť',
                  'Chceš smazat všechny stažené učebnice ze zařízení a uvolnit místo?',
                  [
                    { text: 'Zrušit', style: 'cancel' },
                    {
                      text: 'Vymazat',
                      style: 'destructive',
                      onPress: async () => {
                        await textbookService.clearAllCache(studentIdentity);
                        await refreshData();
                      },
                    },
                  ]
                );
              }}
              hitSlop={8}
              style={styles.clearBtn}
            >
              <Ionicons name="trash-outline" size={13} color="#EF4444" />
              <Text style={styles.clearText}>Smazat</Text>
            </Pressable>
          )}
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
          placeholder="Hledat učebnici, kód nebo autora..."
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

      {/* Unified Segmented Filter Tabs */}
      <View
        style={[
          styles.segmentedFilterBar,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        {(
          [
            ['all', `Vše (${textbooks.length})`],
            ...(enrolledCount > 0 ? [['enrolled', `Předměty (${enrolledCount})`] as const] : []),
            ['cached', `Offline (${cachedCount})`],
            ['available', `Ke stažení (${textbooks.length - cachedCount})`],
          ] as ReadonlyArray<readonly [FilterType, string]>
        ).map(([key, label]) => {
          const active = activeFilter === key;
          return (
            <Pressable
              key={key}
              onPress={() => setActiveFilter(key)}
              style={[
                styles.segmentItem,
                active && {
                  backgroundColor: isDark ? '#2563EB' : '#0F172A',
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.segmentItemText,
                  { color: active ? '#FFFFFF' : theme.secondary },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Books List (Responzivní mřížka na desktopu) */}
      {/* Subject Filter Chips Bar */}
      <View style={{ marginBottom: 14 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subjectFilterScroll}
        >
          <Pressable
            onPress={() => setSelectedSubjectId('all')}
            style={[
              styles.subjectFilterChip,
              selectedSubjectId === 'all' && styles.subjectFilterChipActive,
              {
                backgroundColor:
                  selectedSubjectId === 'all'
                    ? isDark
                      ? '#2563EB'
                      : '#0F172A'
                    : isDark
                    ? 'rgba(255,255,255,0.06)'
                    : '#F1F5F9',
                borderColor: theme.border,
              },
            ]}
          >
            <Text
              style={[
                styles.subjectFilterText,
                { color: selectedSubjectId === 'all' ? '#FFFFFF' : theme.secondary },
              ]}
            >
              Všechny předměty ({textbooks.length})
            </Text>
          </Pressable>

          {subjectList.map((s) => {
            const isSelected = selectedSubjectId === s.id;
            const sTheme = dynamicThemes[s.id];
            const accentColor = sTheme?.primary || (isDark ? '#38BDF8' : '#2563EB');
            const cleanName = cleanSubjectName(s.name);

            return (
              <Pressable
                key={s.id}
                onPress={() => setSelectedSubjectId(s.id)}
                style={[
                  styles.subjectFilterChip,
                  isSelected && styles.subjectFilterChipActive,
                  {
                    backgroundColor: isSelected
                      ? isDark
                        ? '#2563EB'
                        : '#0F172A'
                      : isDark
                      ? 'rgba(255,255,255,0.06)'
                      : '#F1F5F9',
                    borderColor: isSelected ? accentColor : theme.border,
                  },
                ]}
              >
                {s.isEnrolled && (
                  <View
                    style={[
                      styles.subjectPillDot,
                      { backgroundColor: isSelected ? '#34D399' : accentColor },
                    ]}
                  />
                )}
                <Text
                  style={[
                    styles.subjectFilterText,
                    {
                      color: isSelected ? '#FFFFFF' : theme.text,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                >
                  {cleanName} ({s.count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Grouped Subjects & Textbooks List */}
      {groupedSections.length === 0 ? (
        <View
          style={[
            styles.emptyStateCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="book-outline" size={32} color={theme.muted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            {searchQuery ? 'Žádná kniha neodpovídá hledání' : 'Žádné učebnice ve vybraném filtru'}
          </Text>
          <Text style={[styles.emptySub, { color: theme.secondary }]}>
            Zkus změnit filtr předmětů nebo vyhledávací dotaz.
          </Text>
        </View>
      ) : (
        groupedSections.map((section) => {
          const sTheme = dynamicThemes[section.subjectId] || {
            primary: isDark ? '#38BDF8' : '#2563EB',
            light: isDark ? 'rgba(56,189,248,0.12)' : '#EFF6FF',
            border: isDark ? 'rgba(56,189,248,0.3)' : '#BFDBFE',
            code: 'KNIHOVNA',
          };
          const cleanName = cleanSubjectName(section.subjectName);
          const allCached = section.cachedCount === section.books.length;

          return (
            <View key={section.subjectId} style={styles.subjectSectionWrap}>
              {/* Subject Section Header */}
              <View
                style={[
                  styles.subjectSectionHeader,
                  {
                    backgroundColor: theme.surface,
                    borderColor: sTheme.border || theme.border,
                    borderLeftColor: sTheme.primary,
                    borderLeftWidth: 4,
                  },
                ]}
              >
                <View style={styles.subjectHeaderLeft}>
                  <View style={styles.subjectTitleBadgeRow}>
                    <View
                      style={[
                        styles.subjectCodeBadge,
                        { backgroundColor: sTheme.light, borderColor: sTheme.border },
                      ]}
                    >
                      <Text style={[styles.subjectCodeBadgeText, { color: sTheme.primary }]}>
                        {section.subjectCode}
                      </Text>
                    </View>

                    {section.isEnrolled ? (
                      <View
                        style={[
                          styles.enrolledBadge,
                          {
                            backgroundColor: isDark
                              ? 'rgba(16,185,129,0.16)'
                              : '#ECFDF5',
                          },
                        ]}
                      >
                        <Ionicons
                          name="school"
                          size={11}
                          color={isDark ? '#34D399' : '#059669'}
                        />
                        <Text
                          style={[
                            styles.enrolledBadgeText,
                            { color: isDark ? '#34D399' : '#059669' },
                          ]}
                        >
                          Zapsaný předmět
                        </Text>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.enrolledBadge,
                          {
                            backgroundColor: isDark
                              ? 'rgba(255,255,255,0.06)'
                              : '#F1F5F9',
                          },
                        ]}
                      >
                        <Ionicons
                          name="library-outline"
                          size={11}
                          color={theme.secondary}
                        />
                        <Text
                          style={[
                            styles.enrolledBadgeText,
                            { color: theme.secondary },
                          ]}
                        >
                          Knihovna
                        </Text>
                      </View>
                    )}
                  </View>

                  <Text style={[styles.subjectSectionTitle, { color: theme.text }]}>
                    {cleanName}
                  </Text>

                  <Text style={[styles.subjectSectionMeta, { color: theme.secondary }]}>
                    {section.books.length}{' '}
                    {section.books.length === 1
                      ? 'učebnice'
                      : section.books.length < 5
                      ? 'učebnice'
                      : 'učebnic'}
                    {' • '}
                    {allCached ? (
                      <Text style={{ color: isDark ? '#34D399' : '#059669', fontWeight: '600' }}>
                        vše offline v paměti
                      </Text>
                    ) : (
                      <Text>
                        {section.cachedCount} z {section.books.length} v offline paměti
                      </Text>
                    )}
                  </Text>
                </View>

                {/* Quick Subject Download Action */}
                {!allCached && (
                  <Pressable
                    onPress={() => handleDownloadSubjectAll(section.books)}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.subjectQuickDownloadBtn,
                      {
                        backgroundColor: sTheme.light,
                        borderColor: sTheme.border,
                      },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Ionicons name="cloud-download-outline" size={14} color={sTheme.primary} />
                    <Text style={[styles.subjectQuickDownloadText, { color: sTheme.primary }]}>
                      Stáhnout předmět
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* Grid of Books for this Subject */}
              <View style={[styles.booksList, isDesktop && styles.desktopBooksGrid]}>
                {section.books.map((book) => {
                  const isCached = Boolean(cachedMeta[book.id]);
                  const isDownloading = downloadingId === book.id;
                  const totalReadTime = book.chapters.reduce(
                    (acc, c) => acc + c.readTimeMinutes,
                    0
                  );

                  return (
                    <View
                      key={book.id}
                      style={[
                        styles.bookCard,
                        isDesktop && styles.desktopBookCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          shadowColor: theme.cardShadow,
                          shadowOpacity: theme.cardShadowOpacity,
                        },
                      ]}
                    >
                      <View style={styles.cardTop}>
                        <View
                          style={[
                            styles.codeBadge,
                            {
                              backgroundColor: isDark
                                ? 'rgba(255,255,255,0.06)'
                                : '#F1F5F9',
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.codeText,
                              { color: isDark ? '#38BDF8' : '#2563EB' },
                            ]}
                          >
                            {book.code}
                          </Text>
                        </View>

                        {book.id.startsWith('uubook_') && (
                          <View
                            style={[
                              styles.unicornPill,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(56,189,248,0.14)'
                                  : '#EFF6FF',
                                borderColor: isDark
                                  ? 'rgba(56,189,248,0.3)'
                                  : '#BFDBFE',
                              },
                            ]}
                          >
                            <Ionicons
                              name="sparkles"
                              size={11}
                              color={isDark ? '#38BDF8' : '#2563EB'}
                            />
                            <Text
                              style={[
                                styles.unicornPillText,
                                { color: isDark ? '#38BDF8' : '#2563EB' },
                              ]}
                            >
                              Unicorn uuBookKit
                            </Text>
                          </View>
                        )}

                        {isCached ? (
                          <View
                            style={[
                              styles.cachedPill,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(16,185,129,0.14)'
                                  : '#ECFDF5',
                                borderColor: isDark
                                  ? 'rgba(16,185,129,0.3)'
                                  : '#A7F3D0',
                              },
                            ]}
                          >
                            <View style={styles.greenDot} />
                            <Text
                              style={[
                                styles.cachedPillText,
                                { color: isDark ? '#34D399' : '#059669' },
                              ]}
                            >
                              Offline v paměti
                            </Text>
                          </View>
                        ) : (
                          <Text style={[styles.notCachedText, { color: theme.muted }]}>
                            {(book.sizeKb / 1024).toFixed(1)} MB
                          </Text>
                        )}
                      </View>

                      <Text style={[styles.bookTitle, { color: theme.text }]}>
                        {book.title}
                      </Text>
                      <Text style={[styles.bookAuthor, { color: theme.secondary }]}>
                        {book.author}
                      </Text>

                      {/* Chapters & Read Time Tag */}
                      <View style={styles.statsRow}>
                        <View style={styles.statItem}>
                          <Ionicons name="document-text-outline" size={12} color={theme.secondary} />
                          <Text style={[styles.statText, { color: theme.secondary }]}>
                            {book.chapters.length}{' '}
                            {book.chapters.length === 1
                              ? 'kapitola'
                              : book.chapters.length < 5
                              ? 'kapitoly'
                              : 'kapitol'}
                          </Text>
                        </View>
                        <View style={styles.statItem}>
                          <Ionicons name="time-outline" size={12} color={theme.secondary} />
                          <Text style={[styles.statText, { color: theme.secondary }]}>
                            ~{totalReadTime} min čtení
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.cardActions,
                          { borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9' },
                        ]}
                      >
                        <Pressable
                          onPress={() => handleOpenReader(book)}
                          style={({ pressed }) => [
                            styles.readBtn,
                            { backgroundColor: isDark ? '#2563EB' : '#0F172A' },
                            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
                          ]}
                        >
                          <Ionicons name="book-outline" size={15} color="#FFFFFF" />
                          <Text style={styles.readBtnText}>Číst učebnici</Text>
                        </Pressable>

                        {isCached ? (
                          <Pressable
                            onPress={() => handleRemove(book)}
                            hitSlop={8}
                            style={({ pressed }) => [
                              styles.removeBtn,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(255,255,255,0.04)'
                                  : '#F1F5F9',
                              },
                              pressed && { opacity: 0.6 },
                            ]}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={isDark ? '#FB7185' : '#EF4444'}
                            />
                          </Pressable>
                        ) : (
                          <Pressable
                            disabled={isDownloading || isOfflineMode}
                            onPress={() => handleDownload(book)}
                            style={({ pressed }) => [
                              styles.downloadBtn,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(255,255,255,0.08)'
                                  : '#F1F5F9',
                                borderColor: theme.border,
                              },
                              isOfflineMode && { opacity: 0.4 },
                              pressed && { opacity: 0.7 },
                            ]}
                          >
                            {isDownloading ? (
                              <ActivityIndicator
                                size="small"
                                color={isDark ? '#38BDF8' : '#2563EB'}
                              />
                            ) : (
                              <>
                                <Ionicons
                                  name="cloud-download-outline"
                                  size={15}
                                  color={theme.text}
                                />
                                <Text
                                  style={[
                                    styles.downloadBtnText,
                                    { color: theme.text },
                                  ]}
                                >
                                  Stáhnout offline
                                </Text>
                              </>
                            )}
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })
      )}

      {/* Reader Modal Component */}
      <TextbookReaderModal
        visible={readerVisible}
        textbook={activeBook}
        fromCache={readerFromCache}
        cachedAt={readerCachedAt}
        onClose={() => setReaderVisible(false)}
      />

      {/* Import Modal z Unicorn uuBookKit */}
      <Modal
        visible={importModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isImporting) setImportModalVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalTitleGroup}>
                <Ionicons name="cloud-download" size={20} color={isDark ? '#38BDF8' : '#2563EB'} />
                <Text style={[styles.modalTitle, { color: theme.text }]}>
                  Import z Unicorn uuBookKit
                </Text>
              </View>
              <Pressable
                disabled={isImporting}
                onPress={() => setImportModalVisible(false)}
                hitSlop={10}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color={theme.secondary} />
              </Pressable>
            </View>

            {/* Přepínač režimu: Automatický sken vs Jeden odkaz */}
            <View style={styles.modalTabRow}>
              <Pressable
                disabled={isImporting}
                onPress={() => setImportMode('batch')}
                style={[
                  styles.modalTabBtn,
                  importMode === 'batch' && {
                    backgroundColor: isDark ? 'rgba(56, 189, 248, 0.15)' : '#EFF6FF',
                    borderColor: isDark ? 'rgba(56, 189, 248, 0.35)' : '#BFDBFE',
                  },
                ]}
              >
                <Ionicons
                  name="flash-outline"
                  size={14}
                  color={importMode === 'batch' ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary}
                />
                <Text
                  style={[
                    styles.modalTabText,
                    {
                      color: importMode === 'batch' ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary,
                      fontWeight: importMode === 'batch' ? '700' : '500',
                    },
                  ]}
                >
                  ⚡️ Automatický sken (všechny)
                </Text>
              </Pressable>

              <Pressable
                disabled={isImporting}
                onPress={() => setImportMode('single')}
                style={[
                  styles.modalTabBtn,
                  importMode === 'single' && {
                    backgroundColor: isDark ? 'rgba(56, 189, 248, 0.15)' : '#EFF6FF',
                    borderColor: isDark ? 'rgba(56, 189, 248, 0.35)' : '#BFDBFE',
                  },
                ]}
              >
                <Ionicons
                  name="link-outline"
                  size={14}
                  color={importMode === 'single' ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary}
                />
                <Text
                  style={[
                    styles.modalTabText,
                    {
                      color: importMode === 'single' ? (isDark ? '#38BDF8' : '#2563EB') : theme.secondary,
                      fontWeight: importMode === 'single' ? '700' : '500',
                    },
                  ]}
                >
                  Jeden odkaz / AWID
                </Text>
              </Pressable>
            </View>

            {importMode === 'batch' ? (
              <View style={{ gap: 10 }}>
                <Text style={[styles.modalSubtitle, { color: theme.secondary }]}>
                  Zkopíruj ze školního portálu Plus4U celou stránku předmětů nebo studijních materiálů (Ctrl+A &rarr; Ctrl+C) a vlož ji sem. Aplikace sama vyextrahuje všechny učebnice a postahuje je.
                </Text>

                <View style={styles.batchActionRow}>
                  <Pressable
                    disabled={isImporting}
                    onPress={handlePasteClipboard}
                    style={[
                      styles.pasteBtn,
                      {
                        backgroundColor: isDark ? 'rgba(56,189,248,0.1)' : '#EFF6FF',
                        borderColor: isDark ? 'rgba(56,189,248,0.3)' : '#BFDBFE',
                      },
                    ]}
                  >
                    <Ionicons name="clipboard-outline" size={14} color={isDark ? '#38BDF8' : '#2563EB'} />
                    <Text style={[styles.pasteBtnText, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
                      Vložit ze schránky
                    </Text>
                  </Pressable>

                  {batchText.trim().length > 0 && (
                    <View
                      style={[
                        styles.detectedPill,
                        {
                          backgroundColor:
                            extractAllBookUrls(batchText).length > 0
                              ? isDark
                                ? 'rgba(16,185,129,0.15)'
                                : '#ECFDF5'
                              : isDark
                              ? 'rgba(239,68,68,0.1)'
                              : '#FEF2F2',
                          borderColor:
                            extractAllBookUrls(batchText).length > 0 ? '#10B981' : '#EF4444',
                        },
                      ]}
                    >
                      <Ionicons
                        name={extractAllBookUrls(batchText).length > 0 ? 'checkmark-circle' : 'alert-circle'}
                        size={13}
                        color={extractAllBookUrls(batchText).length > 0 ? '#10B981' : '#EF4444'}
                      />
                      <Text
                        style={[
                          styles.detectedPillText,
                          {
                            color:
                              extractAllBookUrls(batchText).length > 0 ? '#10B981' : '#EF4444',
                          },
                        ]}
                      >
                        {extractAllBookUrls(batchText).length > 0
                          ? `Nalezeno ${extractAllBookUrls(batchText).length} učebnic`
                          : 'V textu nebyl nalezen odkaz uuBookKit'}
                      </Text>
                    </View>
                  )}
                </View>

                <TextInput
                  value={batchText}
                  onChangeText={setBatchText}
                  multiline
                  numberOfLines={4}
                  placeholder="Sem vlož text ze stránky předmětů, seznam odkazů nebo zdrojový kód..."
                  placeholderTextColor={isDark ? '#475569' : '#94A3B8'}
                  editable={!isImporting}
                  style={[
                    styles.batchInput,
                    {
                      backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <Text style={[styles.modalSubtitle, { color: theme.secondary }]}>
                  Zadej odkaz na učebnici ze školního portálu Unicorn, nebo vyber z doporučených materiálů:
                </Text>

                {/* Doporučené Unicorn knihy */}
                <View style={styles.knownBooksWrap}>
                  <Text style={[styles.knownLabel, { color: isDark ? '#94A3B8' : '#64748B' }]}>
                    DOPORUČENÉ KNIHY UNICORN UNIVERSITY:
                  </Text>
                  {KNOWN_UNICORN_BOOKS.map((kb) => (
                    <Pressable
                      key={kb.awid}
                      disabled={isImporting}
                      onPress={() => {
                        setImportUrlOrAwid(kb.baseUri);
                        handleImportBook(kb.baseUri);
                      }}
                      style={[
                        styles.knownBookChip,
                        {
                          backgroundColor: isDark ? 'rgba(56,189,248,0.1)' : '#EFF6FF',
                          borderColor: isDark ? 'rgba(56,189,248,0.25)' : '#BFDBFE',
                        },
                      ]}
                    >
                      <Ionicons name="book" size={16} color={isDark ? '#38BDF8' : '#2563EB'} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.knownBookTitle, { color: theme.text }]}>{kb.title}</Text>
                        <Text style={[styles.knownBookSub, { color: theme.secondary }]}>
                          Kód: {kb.subjectCode} • AWID: {kb.awid.slice(0, 8)}...
                        </Text>
                      </View>
                      <Ionicons name="arrow-forward" size={15} color={isDark ? '#38BDF8' : '#2563EB'} />
                    </Pressable>
                  ))}
                </View>

                {/* Ruční zadání URL nebo AWID */}
                <View style={styles.inputSection}>
                  <Text style={[styles.inputLabel, { color: isDark ? '#CBD5E1' : '#475569' }]}>
                    Nebo vlož odkaz na uuBookKit či AWID:
                  </Text>
                  <TextInput
                    value={importUrlOrAwid}
                    onChangeText={setImportUrlOrAwid}
                    placeholder="https://uuapp.plus4u.net/uu-bookkit-maing01/<awid>/..."
                    placeholderTextColor={isDark ? '#475569' : '#94A3B8'}
                    editable={!isImporting}
                    style={[
                      styles.importInput,
                      {
                        backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F8FAFC',
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                </View>
              </View>
            )}

            {/* Zobrazení průběhu stahování */}
            {isImporting && (
              <View style={styles.importProgressWrap}>
                <ActivityIndicator size="small" color={isDark ? '#38BDF8' : '#2563EB'} />
                <Text style={[styles.importProgressText, { color: theme.text }]}>
                  {importProgress
                    ? `Stahuji ${importProgress.done} z ${importProgress.total}: ${importProgress.title}...`
                    : 'Navazuji spojení s Unicorn uuBookKit...'}
                </Text>
              </View>
            )}

            {/* Chybová zpráva */}
            {importError && (
              <View style={styles.importErrorWrap}>
                <Ionicons name="alert-circle" size={16} color="#EF4444" />
                <Text style={styles.importErrorText}>{importError}</Text>
              </View>
            )}

            {/* Akční tlačítka */}
            <View style={styles.modalActionRow}>
              <Pressable
                disabled={isImporting}
                onPress={() => setImportModalVisible(false)}
                style={[styles.modalCancelBtn, { borderColor: theme.border }]}
              >
                <Text style={[styles.modalCancelText, { color: theme.secondary }]}>Zavřít</Text>
              </Pressable>

              <Pressable
                disabled={isImporting || (importMode === 'batch' && extractAllBookUrls(batchText).length === 0)}
                onPress={() => (importMode === 'batch' ? handleBatchImport() : handleImportBook())}
                style={[
                  styles.modalConfirmBtn,
                  { backgroundColor: isDark ? '#0284C7' : '#2563EB' },
                  (isImporting || (importMode === 'batch' && extractAllBookUrls(batchText).length === 0)) && {
                    opacity: 0.5,
                  },
                ]}
              >
                <Ionicons name="download" size={15} color="#FFFFFF" />
                <Text style={styles.modalConfirmText}>
                  {isImporting
                    ? 'Stahuji...'
                    : importMode === 'batch'
                    ? `Automaticky načíst vše (${extractAllBookUrls(batchText).length})`
                    : 'Stáhnout učebnici'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 4,
  },
  header: {
    gap: 2,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  offlineTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  offlineToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  importTopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  importTopBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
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
  storageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.medium,
    borderWidth: 1,
  },
  storageLeft: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storageText: {
    flexShrink: 1,
    fontSize: 12.5,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  clearText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#EF4444',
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
  segmentedFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 9,
  },
  segmentItemText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  subjectFilterScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  subjectFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  subjectFilterChipActive: {
    borderColor: 'transparent',
  },
  subjectPillDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  subjectFilterText: {
    fontSize: 12.5,
  },
  subjectSectionWrap: {
    marginBottom: 26,
  },
  subjectSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: radius.medium,
    borderWidth: 1,
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 10,
  },
  subjectHeaderLeft: {
    flex: 1,
    minWidth: 200,
    gap: 4,
  },
  subjectTitleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  subjectCodeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  subjectCodeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  enrolledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  enrolledBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subjectSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  subjectSectionMeta: {
    fontSize: 12,
  },
  subjectQuickDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  subjectQuickDownloadText: {
    fontSize: 12,
    fontWeight: '700',
  },
  booksList: {
    gap: 12,
    marginTop: 4,
    marginBottom: 20,
  },
  desktopBooksGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  bookCard: {
    borderRadius: radius.medium,
    padding: 16,
    borderWidth: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
    gap: 8,
  },
  desktopBookCard: {
    width: '48.8%',
    flexGrow: 1,
    minWidth: 320,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  codeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  codeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  cachedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  cachedPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  notCachedText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bookTitle: {
    fontSize: 16.5,
    fontWeight: isIOS ? '800' : '700',
    lineHeight: 22,
  },
  bookAuthor: {
    fontSize: 12.5,
    lineHeight: 16,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 2,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    marginTop: 4,
  },
  readBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  readBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  removeBtn: {
    padding: 8,
    borderRadius: radius.pill,
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  downloadBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyStateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    borderRadius: radius.medium,
    borderWidth: 1,
    gap: 8,
    marginTop: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 12.5,
  },

  // Unicorn uuBookKit Badge
  unicornPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  unicornPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  // Import Modal Styles
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 540,
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    elevation: 20,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  knownBooksWrap: {
    gap: 8,
  },
  knownLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  knownBookChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  knownBookTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  knownBookSub: {
    fontSize: 11,
    marginTop: 2,
  },
  inputSection: {
    gap: 8,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  importInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  importProgressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  importProgressText: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  importErrorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  importErrorText: {
    color: '#EF4444',
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalConfirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalConfirmText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Batch Automation Styles
  modalTabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  modalTabText: {
    fontSize: 12,
  },
  batchActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  pasteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  pasteBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  detectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  detectedPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  batchInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12.5,
    minHeight: 88,
    textAlignVertical: 'top',
  },
});
