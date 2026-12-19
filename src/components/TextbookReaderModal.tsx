import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isIOS, isWeb, useResponsiveLayout } from '../theme/platform';
import { colors, radius, useAppTheme } from '../theme/theme';
import type { Textbook } from '../types/models';

type Props = {
  visible: boolean;
  textbook: Textbook | null;
  fromCache: boolean;
  cachedAt?: string;
  onClose: () => void;
};

export function TextbookReaderModal({
  visible,
  textbook,
  fromCache,
  cachedAt,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { isSidebar } = useResponsiveLayout();

  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [fontSizeOffset, setFontSizeOffset] = useState<number>(0); // -2, 0, +2, +4
  const [completedChapters, setCompletedChapters] = useState<Record<string, boolean>>({});
  const [bookmarkedChapters, setBookmarkedChapters] = useState<Record<string, boolean>>({});
  const [copiedSnippetIndex, setCopiedSnippetIndex] = useState<number | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Desktop keyboard navigation: Escape to close, Left/Right arrows to switch chapters
  useEffect(() => {
    if (!visible || !isWeb || typeof window === 'undefined' || !textbook?.chapters?.length) return;
    const total = textbook.chapters.length;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setActiveChapterIndex((prev) => Math.min(total - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setActiveChapterIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose, textbook?.chapters?.length]);

  // Restore saved chapter index & completed chapters from storage
  useEffect(() => {
    if (!textbook?.id || !visible) return;
    const progressKey = `studentflow.reading.progress.${textbook.id}`;
    AsyncStorage.getItem(progressKey).then((saved) => {
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (
            typeof parsed.chapterIndex === 'number' &&
            parsed.chapterIndex >= 0 &&
            parsed.chapterIndex < textbook.chapters.length
          ) {
            setActiveChapterIndex(parsed.chapterIndex);
          }
          if (parsed.completed && typeof parsed.completed === 'object') {
            setCompletedChapters(parsed.completed);
          }
          if (parsed.bookmarks && typeof parsed.bookmarks === 'object') {
            setBookmarkedChapters(parsed.bookmarks);
          }
        } catch {}
      }
    });
  }, [textbook?.id, visible]);

  const saveProgress = (
    idx: number,
    completed: Record<string, boolean>,
    bookmarks: Record<string, boolean> = bookmarkedChapters
  ) => {
    if (!textbook?.id) return;
    const progressKey = `studentflow.reading.progress.${textbook.id}`;
    AsyncStorage.setItem(
      progressKey,
      JSON.stringify({ chapterIndex: idx, completed, bookmarks })
    ).catch(() => {});
  };

  if (!textbook || !textbook.chapters.length) return null;

  const chapters = textbook.chapters;
  const currentChapter = chapters[activeChapterIndex] ?? chapters[0];
  if (!currentChapter) return null;

  const isCurrentChapterCompleted = Boolean(completedChapters[currentChapter.id]);
  const isCurrentChapterBookmarked = Boolean(bookmarkedChapters[currentChapter.id]);
  const completedCount = chapters.filter((ch) => Boolean(completedChapters[ch.id])).length;
  const completedPercent = Math.round((completedCount / chapters.length) * 100);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleSections = normalizedQuery
    ? currentChapter.sections.filter(
        (sec) =>
          sec.heading.toLowerCase().includes(normalizedQuery) ||
          sec.body.toLowerCase().includes(normalizedQuery) ||
          (sec.codeSnippet && sec.codeSnippet.toLowerCase().includes(normalizedQuery)) ||
          (sec.tip && sec.tip.toLowerCase().includes(normalizedQuery))
      )
    : currentChapter.sections;

  const bookWideMatches = normalizedQuery
    ? chapters
        .map((ch, idx) => {
          const hits = ch.sections.filter(
            (sec) =>
              sec.heading.toLowerCase().includes(normalizedQuery) ||
              sec.body.toLowerCase().includes(normalizedQuery) ||
              (sec.codeSnippet && sec.codeSnippet.toLowerCase().includes(normalizedQuery)) ||
              (sec.tip && sec.tip.toLowerCase().includes(normalizedQuery))
          ).length;
          return { idx, title: ch.title, hits };
        })
        .filter((m) => m.hits > 0)
    : [];

  const toggleChapterBookmarked = () => {
    setBookmarkedChapters((prev) => {
      const next = {
        ...prev,
        [currentChapter.id]: !prev[currentChapter.id],
      };
      saveProgress(activeChapterIndex, completedChapters, next);
      return next;
    });
  };

  const toggleChapterCompleted = () => {
    setCompletedChapters((prev) => {
      const next = {
        ...prev,
        [currentChapter.id]: !prev[currentChapter.id],
      };
      saveProgress(activeChapterIndex, next);
      return next;
    });
  };

  const handleSelectChapter = (idx: number) => {
    setActiveChapterIndex(idx);
    saveProgress(idx, completedChapters);
  };

  const handleCopyCode = (sIndex: number) => {
    setCopiedSnippetIndex(sIndex);
    setTimeout(() => {
      setCopiedSnippetIndex(null);
    }, 2000);
  };

  const baseBodyFontSize = 15 + fontSizeOffset;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, 14),
            backgroundColor: theme.background,
          },
        ]}
      >
        {/* Modal Header */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: isDark ? '#0D1424' : '#FFFFFF',
              borderBottomColor: theme.border,
            },
          ]}
        >
          <View style={styles.headerLeft}>
            <View style={styles.headerBadgeRow}>
              <Text
                style={[
                  styles.bookCode,
                  { color: isDark ? '#38BDF8' : '#2563EB' },
                ]}
              >
                {textbook.code}
              </Text>
              <View
                style={[
                  styles.dotSeparator,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255,255,255,0.2)'
                      : 'rgba(15,23,42,0.2)',
                  },
                ]}
              />
              <Text style={styles.offlineStatus}>
                {fromCache ? 'Offline' : 'Online'} · Přečteno {completedCount}/{chapters.length} ({completedPercent}%)
              </Text>
            </View>
            <Text
              style={[styles.bookTitle, { color: theme.text }]}
              numberOfLines={1}
            >
              {textbook.title}
            </Text>
          </View>

          {/* Controls: Bookmark, Search, Font Size & Close */}
          <View style={styles.headerControls}>
            <Pressable
              onPress={toggleChapterBookmarked}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={isCurrentChapterBookmarked ? 'Odebrat záložku kapitoly' : 'Přidat záložku kapitoly'}
              style={[
                styles.controlBtn,
                {
                  backgroundColor: isCurrentChapterBookmarked
                    ? isDark
                      ? 'rgba(245,158,11,0.2)'
                      : '#FEF3C7'
                    : isDark
                    ? 'rgba(255,255,255,0.08)'
                    : '#F1F5F9',
                  borderColor: isCurrentChapterBookmarked ? '#F59E0B' : theme.border,
                },
              ]}
            >
              <Ionicons
                name={isCurrentChapterBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={16}
                color={isCurrentChapterBookmarked ? '#F59E0B' : theme.secondary}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                setShowSearch((prev) => {
                  if (prev) setSearchQuery('');
                  return !prev;
                });
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Hledat v kapitole"
              style={[
                styles.controlBtn,
                {
                  backgroundColor: showSearch
                    ? isDark
                      ? 'rgba(56,189,248,0.18)'
                      : '#EFF6FF'
                    : isDark
                    ? 'rgba(255,255,255,0.08)'
                    : '#F1F5F9',
                  borderColor: showSearch
                    ? isDark
                      ? '#38BDF8'
                      : '#2563EB'
                    : theme.border,
                },
              ]}
            >
              <Ionicons
                name="search-outline"
                size={15}
                color={showSearch ? (isDark ? '#38BDF8' : '#2563EB') : theme.text}
              />
            </Pressable>

            {/* Font size toggle */}
            <Pressable
              onPress={() =>
                setFontSizeOffset((prev) => (prev >= 4 ? -2 : prev + 2))
              }
              hitSlop={8}
              style={[
                styles.controlBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.08)'
                    : '#F1F5F9',
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.fontControlText,
                  { color: isDark ? '#38BDF8' : '#2563EB' },
                ]}
              >
                {fontSizeOffset === -2 ? 'A-' : fontSizeOffset === 4 ? 'A++' : 'A+'}
              </Text>
            </Pressable>

            <Pressable
              onPress={onClose}
              hitSlop={12}
              style={({ pressed }) => [
                styles.closeBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.08)'
                    : '#F1F5F9',
                  borderColor: theme.border,
                },
                pressed && { opacity: 0.6 },
              ]}
            >
              <Ionicons name="close" size={18} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {/* Overall Reading Progress Line */}
        <View
          style={{
            height: 2.5,
            width: '100%',
            backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#E2E8F0',
          }}
        >
          <View
            style={{
              height: '100%',
              width: `${completedPercent}%`,
              backgroundColor: '#10B981',
            }}
          />
        </View>

        {/* Optional Whole-Book Search Bar */}
        {showSearch && (
          <View
            style={{
              backgroundColor: isDark ? '#0B1120' : '#F8FAFC',
              borderBottomWidth: 1,
              borderBottomColor: theme.border,
            }}
          >
            <View
              style={[
                styles.readerSearchBar,
                {
                  backgroundColor: 'transparent',
                  borderBottomWidth: 0,
                },
              ]}
            >
              <Ionicons name="search-outline" size={16} color={theme.secondary} />
              <TextInput
                autoFocus
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Hledat pojem nebo kód v celé učebnici..."
                placeholderTextColor={theme.muted}
                style={[styles.readerSearchInput, { color: theme.text }]}
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={theme.secondary} />
                </Pressable>
              )}
            </View>
            {normalizedQuery.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 8 }}
              >
                {bookWideMatches.length === 0 ? (
                  <Text style={{ fontSize: 12, color: theme.muted }}>
                    V žádné kapitole nebyl výraz nalezen.
                  </Text>
                ) : (
                  bookWideMatches.map((m) => (
                    <Pressable
                      key={m.idx}
                      onPress={() => handleSelectChapter(m.idx)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 99,
                        backgroundColor:
                          m.idx === activeChapterIndex
                            ? isDark
                              ? '#2563EB'
                              : '#1D4ED8'
                            : isDark
                            ? 'rgba(56,189,248,0.14)'
                            : '#EFF6FF',
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: m.idx === activeChapterIndex ? '#FFFFFF' : isDark ? '#38BDF8' : '#2563EB',
                          maxWidth: 180,
                        }}
                      >
                        {m.title} ({m.hits})
                      </Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            )}
          </View>
        )}

        {/* Chapter Switcher Bar (Mobile/Tablet top bar) & Reader Body (with Desktop TOC Sidebar) */}
        {!isSidebar && (
          <View
            style={[
              styles.chapterTabsBar,
              {
                backgroundColor: isDark ? '#0D1424' : '#F8FAFC',
                borderBottomColor: theme.border,
              },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabsScroll}
            >
              {chapters.map((ch, idx) => {
                const isActive = idx === activeChapterIndex;
                const isChDone = Boolean(completedChapters[ch.id]);

                return (
                  <Pressable
                    key={ch.id}
                    onPress={() => handleSelectChapter(idx)}
                    style={[
                      styles.tabItem,
                      {
                        backgroundColor: isActive
                          ? isDark
                            ? '#2563EB'
                            : '#0F172A'
                          : isDark
                          ? 'rgba(255,255,255,0.05)'
                          : '#F1F5F9',
                      },
                    ]}
                  >
                    {isChDone && (
                      <Ionicons
                        name="checkmark-circle"
                        size={13}
                        color={isActive ? '#34D399' : '#10B981'}
                        style={{ marginRight: 4 }}
                      />
                    )}
                    <Text
                      style={[
                        styles.tabText,
                        { color: isActive ? '#FFFFFF' : theme.secondary },
                      ]}
                    >
                      Kapitola {ch.order}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        <View style={{ flex: 1, flexDirection: isSidebar ? 'row' : 'column' }}>
          {isSidebar && (
            <View
              style={[
                styles.desktopTocSidebar,
                {
                  backgroundColor: isDark ? '#0B1120' : '#F8FAFC',
                  borderRightColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.desktopTocHeading, { color: theme.muted }]}>
                OBSAH UČEBNICE ({chapters.length})
              </Text>
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 4, paddingBottom: 80 }}
              >
                {chapters.map((ch, idx) => {
                  const isActive = idx === activeChapterIndex;
                  const isChDone = Boolean(completedChapters[ch.id]);

                  return (
                    <Pressable
                      key={ch.id}
                      onPress={() => handleSelectChapter(idx)}
                      style={[
                        styles.desktopTocItem,
                        isActive && {
                          backgroundColor: isDark
                            ? 'rgba(56,189,248,0.12)'
                            : '#EFF6FF',
                          borderColor: isDark
                            ? 'rgba(56,189,248,0.25)'
                            : '#BFDBFE',
                        },
                      ]}
                    >
                      <View style={styles.desktopTocItemTop}>
                        <Text
                          style={[
                            styles.desktopTocOrder,
                            {
                              color: isActive
                                ? isDark
                                  ? '#38BDF8'
                                  : '#2563EB'
                                : theme.secondary,
                            },
                          ]}
                        >
                          Kapitola {ch.order}
                        </Text>
                        {isChDone && (
                          <Ionicons
                            name="checkmark-circle"
                            size={14}
                            color="#10B981"
                          />
                        )}
                      </View>
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.desktopTocTitle,
                          {
                            color: isActive ? theme.text : theme.secondary,
                            fontWeight: isActive ? '700' : '500',
                          },
                        ]}
                      >
                        {ch.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Reader Body */}
          <ScrollView
            style={styles.contentScroll}
            scrollEventThrottle={16}
            removeClippedSubviews={Platform.OS === 'android'}
            contentContainerStyle={[
              styles.contentContainer,
              { paddingBottom: insets.bottom + 90 },
            ]}
            showsVerticalScrollIndicator={false}
          >
          {/* Chapter Meta & Read status toggle */}
          <View style={styles.chapterMetaRow}>
            <View style={styles.chapterMeta}>
              <Text
                style={[
                  styles.readTime,
                  { color: isDark ? '#38BDF8' : '#2563EB' },
                ]}
              >
                {currentChapter.readTimeMinutes} min čtení · Kapitola {currentChapter.order}
              </Text>
              <Text style={[styles.chapterHeading, { color: theme.text }]}>
                {currentChapter.title}
              </Text>
            </View>

            <Pressable
              onPress={toggleChapterCompleted}
              style={({ pressed }) => [
                styles.markDoneBtn,
                isCurrentChapterCompleted
                  ? {
                      backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5',
                      borderColor: isDark ? 'rgba(16,185,129,0.35)' : '#A7F3D0',
                    }
                  : {
                      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                      borderColor: theme.border,
                    },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons
                name={isCurrentChapterCompleted ? 'checkmark-circle' : 'ellipse-outline'}
                size={16}
                color={
                  isCurrentChapterCompleted
                    ? '#10B981'
                    : isDark
                    ? '#64748B'
                    : '#94A3B8'
                }
              />
              <Text
                style={[
                  styles.markDoneText,
                  {
                    color: isCurrentChapterCompleted
                      ? isDark
                        ? '#34D399'
                        : '#059669'
                      : theme.secondary,
                  },
                ]}
              >
                {isCurrentChapterCompleted ? 'Přečteno' : 'Označit'}
              </Text>
            </Pressable>
          </View>

          {/* Clean Summary Card */}
          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderLeftColor: isDark ? '#38BDF8' : '#2563EB',
              },
            ]}
          >
            <View style={styles.summaryHeader}>
              <Ionicons
                name="bulb-outline"
                size={16}
                color={isDark ? '#38BDF8' : '#2563EB'}
              />
              <Text
                style={[
                  styles.summaryLabel,
                  { color: isDark ? '#38BDF8' : '#2563EB' },
                ]}
              >
                HLAVNÍ MYŠLENKA
              </Text>
            </View>
            <Text
              style={[
                styles.summaryText,
                { color: theme.text, fontSize: baseBodyFontSize },
              ]}
            >
              {currentChapter.summary}
            </Text>
          </View>

          {/* Sections */}
          {visibleSections.length === 0 ? (
            <View style={{ paddingVertical: 24, alignItems: 'center' }}>
              <Text style={{ color: theme.secondary, fontSize: 13.5 }}>
                V této kapitole nebyl nalezen výraz „{searchQuery}“.
              </Text>
            </View>
          ) : (
          visibleSections.map((section, sIndex) => (
            <View key={sIndex} style={styles.sectionBlock}>
              <Text style={[styles.sectionHeading, { color: theme.text }]}>
                {section.heading}
              </Text>
              <Text
                style={[
                  styles.sectionBody,
                  {
                    color: isDark ? '#CBD5E1' : '#334155',
                    fontSize: baseBodyFontSize,
                    lineHeight: baseBodyFontSize * 1.55,
                  },
                ]}
              >
                {section.body}
              </Text>

              {section.codeSnippet && (
                <View style={styles.codeContainer}>
                  <View style={styles.codeHeader}>
                    <Text style={styles.codeHeaderLang}>TYPESCRIPT</Text>
                    <Pressable
                      onPress={() => handleCopyCode(sIndex)}
                      hitSlop={8}
                      style={styles.copyBtn}
                    >
                      <Ionicons
                        name={copiedSnippetIndex === sIndex ? 'checkmark' : 'copy-outline'}
                        size={13}
                        color={copiedSnippetIndex === sIndex ? '#34D399' : '#94A3B8'}
                      />
                      <Text
                        style={[
                          styles.copyBtnText,
                          {
                            color:
                              copiedSnippetIndex === sIndex
                                ? '#34D399'
                                : '#94A3B8',
                          },
                        ]}
                      >
                        {copiedSnippetIndex === sIndex ? 'Zkopírováno' : 'Kopírovat'}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.codeBlock}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <Text style={styles.codeText}>{section.codeSnippet}</Text>
                    </ScrollView>
                  </View>
                </View>
              )}

              {section.tip && (
                <View
                  style={[
                    styles.tipBlock,
                    {
                      backgroundColor: isDark
                        ? 'rgba(56,189,248,0.08)'
                        : '#F0F9FF',
                      borderColor: isDark
                        ? 'rgba(56,189,248,0.25)'
                        : '#BAE6FD',
                    },
                  ]}
                >
                  <Ionicons
                    name="information-circle"
                    size={17}
                    color={isDark ? '#38BDF8' : '#0284C7'}
                  />
                  <Text
                    style={[
                      styles.tipText,
                      {
                        color: isDark ? '#BAE6FD' : '#0369A1',
                        fontSize: baseBodyFontSize - 1,
                      },
                    ]}
                  >
                    {section.tip}
                  </Text>
                </View>
              )}
            </View>
          ))
          )}
        </ScrollView>
        </View>

        {/* Sticky Navigation Footer */}
        <View
          style={[
            styles.footer,
            {
              paddingBottom: Math.max(insets.bottom, 12),
              backgroundColor: isDark ? '#0D1424' : '#FFFFFF',
              borderTopColor: theme.border,
            },
          ]}
        >
          <Pressable
            disabled={activeChapterIndex === 0}
            onPress={() => handleSelectChapter(Math.max(0, activeChapterIndex - 1))}
            style={({ pressed }) => [
              styles.navBtn,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
                borderColor: theme.border,
              },
              activeChapterIndex === 0 && { opacity: 0.3 },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="chevron-back" size={16} color={theme.text} />
            <Text style={[styles.navBtnText, { color: theme.text }]}>Předchozí</Text>
          </Pressable>

          <Text style={[styles.pageText, { color: theme.secondary }]}>
            {activeChapterIndex + 1} z {chapters.length}
          </Text>

          <Pressable
            disabled={activeChapterIndex === chapters.length - 1}
            onPress={() =>
              handleSelectChapter(Math.min(chapters.length - 1, activeChapterIndex + 1))
            }
            style={({ pressed }) => [
              styles.navBtn,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
                borderColor: theme.border,
              },
              activeChapterIndex === chapters.length - 1 && { opacity: 0.3 },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Text style={[styles.navBtnText, { color: theme.text }]}>Další</Text>
            <Ionicons name="chevron-forward" size={16} color={theme.text} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
    paddingRight: 12,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  fontControlText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  headerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  bookCode: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dotSeparator: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  offlineStatus: {
    fontSize: 11,
    color: '#10B981',
    fontWeight: '700',
  },
  bookTitle: {
    fontSize: 15,
    fontWeight: isIOS ? '800' : '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  chapterTabsBar: {
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  readerSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  readerSearchInput: {
    flex: 1,
    fontSize: 13.5,
    minHeight: 24,
    padding: 0,
  },
  tabsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  desktopTocSidebar: {
    width: 260,
    borderRightWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 16,
  },
  desktopTocHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    paddingHorizontal: 8,
    marginBottom: 10,
  },
  desktopTocItem: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 3,
  },
  desktopTocItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  desktopTocOrder: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  desktopTocTitle: {
    fontSize: 13,
    lineHeight: 17,
  },
  contentScroll: {
    flex: 1,
  },
  contentContainer: {
    padding: 18,
    gap: 18,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
  },
  chapterMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  chapterMeta: {
    flex: 1,
    gap: 3,
  },
  readTime: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  chapterHeading: {
    fontSize: 22,
    fontWeight: isIOS ? '800' : '700',
    lineHeight: 28,
  },
  markDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  markDoneText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  summaryCard: {
    padding: 14,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderLeftWidth: 4,
    gap: 6,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  summaryText: {
    lineHeight: 22,
    fontWeight: '500',
  },
  sectionBlock: {
    gap: 8,
    marginTop: 4,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: isIOS ? '800' : '700',
  },
  sectionBody: {
    lineHeight: 23,
  },
  codeContainer: {
    backgroundColor: '#0F172A',
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: '#334155',
    overflow: 'hidden',
    marginTop: 6,
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  codeHeaderLang: {
    color: '#94A3B8',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  copyBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  codeBlock: {
    padding: 14,
  },
  codeText: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
    fontSize: 12.5,
    color: '#38BDF8',
    lineHeight: 18,
  },
  tipBlock: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: radius.medium,
    borderWidth: 1,
    marginTop: 4,
  },
  tipText: {
    flex: 1,
    lineHeight: 20,
    fontWeight: '500',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  navBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pageText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
