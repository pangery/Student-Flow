import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isWeb, useResponsiveLayout } from '../theme/platform';
import { useAppTheme, useThemeMode } from '../theme/theme';

type ExtendedTabBarProps = BottomTabBarProps & {
  connected?: boolean;
  isSyncing?: boolean;
  studentName?: string;
  activeTasksCount?: number;
  onOpenSearch?: () => void;
  onOpenSettings?: () => void;
};

export function AdaptiveTabBar({
  state,
  descriptors,
  navigation,
  connected = false,
  isSyncing = false,
  studentName,
  activeTasksCount = 0,
  onOpenSearch,
  onOpenSettings,
}: ExtendedTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isSidebar, isTablet, isMacOS } = useResponsiveLayout();
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { mode: themeMode, cycleMode } = useThemeMode();

  const activeColor = isDark ? '#38BDF8' : '#2563EB';
  const inactiveColor = isDark ? '#64748B' : '#94A3B8';

  // Keyboard shortcuts on Web/Desktop: Alt+1..5 or Cmd/Ctrl+1..5 to switch tabs
  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.altKey || e.metaKey || e.ctrlKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < state.routes.length) {
          const route = state.routes[idx];
          if (route) {
            e.preventDefault();
            navigation.navigate(route.name);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigation, state.routes]);

  // Plnohodnotný nativní Desktop Sidebar pro macOS / PC / Web
  if (isSidebar) {
    return (
      <View
        style={[
          styles.desktopSidebar,
          {
            backgroundColor: isDark ? '#0B1120' : '#FFFFFF',
            borderRightColor: theme.border,
            paddingTop: isMacOS ? 46 : 22,
          },
        ]}
      >
        <View>
          {/* Brand Hlavička aplikace */}
          <View style={styles.desktopBrandWrap}>
            <View style={styles.desktopBrandRow}>
              <View
                style={[
                  styles.desktopLogoIcon,
                  {
                    backgroundColor: isDark ? '#0284C7' : '#2563EB',
                  },
                ]}
              >
                <Ionicons name="school" size={18} color="#FFFFFF" />
              </View>
              <View style={styles.desktopBrandTextWrap}>
                <Text style={[styles.desktopBrandTitle, { color: theme.text }]}>
                  StudentFlow
                </Text>
                <Text style={[styles.desktopBrandSubtitle, { color: isDark ? '#38BDF8' : '#2563EB' }]}>
                  UNICORN UNIVERSITY
                </Text>
              </View>
            </View>

            {/* Quick Search Button in Sidebar */}
            {Boolean(onOpenSearch) && (
              <Pressable
                onPress={onOpenSearch}
                style={({ pressed, hovered }: any) => [
                  styles.desktopSearchBtn,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
                    borderColor: theme.border,
                  },
                  (pressed || hovered) && {
                    borderColor: isDark ? 'rgba(56,189,248,0.4)' : '#BFDBFE',
                  },
                ]}
              >
                <Ionicons name="search-outline" size={15} color={theme.secondary} />
                <Text style={[styles.desktopSearchText, { color: theme.secondary }]}>
                  Hledat...
                </Text>
                <Text style={[styles.desktopShortcutHint, { color: theme.muted }]}>
                  ⌘K
                </Text>
              </Pressable>
            )}
          </View>

          {/* Sekce položek navigace */}
          <View style={styles.desktopNavSection}>
            <Text style={[styles.desktopSectionLabel, { color: theme.muted }]}>
              MENU
            </Text>

            {state.routes.map((route, index) => {
              const isFocused = state.index === index;
              const { options } = descriptors[route.key] ?? {};
              const label =
                options?.tabBarLabel !== undefined
                  ? String(options.tabBarLabel)
                  : options?.title !== undefined
                  ? options.title
                  : route.name;

              const onPress = () => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigation.navigate(route.name);
                }
              };

              const iconName = getIOSIcon(route.name, isFocused);
              const showBadge = route.name === 'Úkoly' && activeTasksCount > 0;

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isFocused }}
                  accessibilityLabel={label}
                  onPress={onPress}
                  style={({ pressed, hovered }: any) => [
                    styles.desktopNavItem,
                    isFocused && {
                      backgroundColor: isDark
                        ? 'rgba(56, 189, 248, 0.12)'
                        : '#EFF6FF',
                      borderColor: isDark
                        ? 'rgba(56, 189, 248, 0.24)'
                        : '#BFDBFE',
                    },
                    !isFocused &&
                      hovered && {
                        backgroundColor: isDark
                          ? 'rgba(255, 255, 255, 0.04)'
                          : '#F1F5F9',
                      },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons
                    name={iconName}
                    size={19}
                    color={isFocused ? activeColor : inactiveColor}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.desktopNavLabel,
                      {
                        color: isFocused ? activeColor : isDark ? '#CBD5E1' : '#475569',
                        fontWeight: isFocused ? '700' : '500',
                      },
                    ]}
                  >
                    {label}
                  </Text>

                  {showBadge ? (
                    <View
                      style={[
                        styles.desktopCountBadge,
                        {
                          backgroundColor: isFocused
                            ? activeColor
                            : isDark
                            ? 'rgba(255,255,255,0.08)'
                            : '#E2E8F0',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.desktopCountBadgeText,
                          { color: isFocused ? '#FFFFFF' : theme.secondary },
                        ]}
                      >
                        {activeTasksCount}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.desktopShortcutHint, { color: theme.muted }]}>
                      ⌘{index + 1}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Spodní panel stavu synchronizace a přepínač vzhledu */}
        <View
          style={[
            styles.desktopFooterCard,
            {
              backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
              borderColor: theme.border,
            },
          ]}
        >
          <View style={styles.desktopStatusRow}>
            <View
              style={[
                styles.desktopStatusDot,
                {
                  backgroundColor: isSyncing
                    ? '#38BDF8'
                    : connected
                    ? '#10B981'
                    : '#F59E0B',
                },
              ]}
            />
            <Text
              numberOfLines={1}
              style={[styles.desktopStatusText, { color: theme.text }]}
            >
              {isSyncing
                ? 'Synchronizuji Plus4U...'
                : connected
                ? studentName || 'Plus4U připojeno'
                : 'Offline režim'}
            </Text>

            {onOpenSettings && (
              <Pressable
                onPress={onOpenSettings}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Otevřít nastavení"
                style={({ pressed }) => [
                  styles.desktopThemeToggle,
                  {
                    backgroundColor: isDark ? 'rgba(56,189,248,0.12)' : '#EFF6FF',
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons
                  name="settings-outline"
                  size={13}
                  color={isDark ? '#38BDF8' : '#2563EB'}
                />
              </Pressable>
            )}

            <Pressable
              onPress={cycleMode}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Přepnout vzhled"
              style={({ pressed }) => [
                styles.desktopThemeToggle,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0',
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={
                  themeMode === 'system'
                    ? 'contrast-outline'
                    : themeMode === 'dark'
                    ? 'moon-outline'
                    : 'sunny-outline'
                }
                size={13}
                color={theme.text}
              />
            </Pressable>
          </View>
          <Text style={[styles.desktopVersionText, { color: theme.secondary }]}>
            {connected ? 'Školní účet synchronizován' : 'Lokální úložiště aktivní'}
          </Text>
        </View>
      </View>
    );
  }

  // Mobilní a tabletová navigační lišta
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.floatingContainer,
        {
          bottom: Math.max(insets.bottom + 4, 14),
          left: Math.max(insets.left + 16, 16),
          right: Math.max(insets.right + 16, 16),
          maxWidth: isTablet ? 620 : 500,
        },
      ]}
    >
      <View
        style={[
          styles.floatingBarWrap,
          {
            shadowColor: isDark ? '#000000' : '#0F172A',
            shadowOpacity: isDark ? 0.35 : 0.08,
          },
        ]}
      >
        <View
          style={[
            styles.floatingBarGradient,
            {
              backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.97)',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.08)',
            },
          ]}
        >
          <View style={styles.navRow}>
            {state.routes.map((route, index) => {
              const isFocused = state.index === index;
              const { options } = descriptors[route.key] ?? {};
              const label =
                options?.tabBarLabel !== undefined
                  ? String(options.tabBarLabel)
                  : options?.title !== undefined
                  ? options.title
                  : route.name;

              const onPress = () => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigation.navigate(route.name);
                }
              };

              const iconName = getIOSIcon(route.name, isFocused);
              const showBadge = route.name === 'Úkoly' && activeTasksCount > 0;

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isFocused }}
                  accessibilityLabel={label}
                  onPress={onPress}
                  style={({ pressed }) => [
                    styles.navTabItem,
                    isTablet && styles.navTabItemTablet,
                    isFocused && [
                      styles.navTabItemActive,
                      {
                        backgroundColor: isDark
                          ? 'rgba(56, 189, 248, 0.12)'
                          : 'rgba(37, 99, 235, 0.08)',
                      },
                    ],
                    pressed && { opacity: 0.75, transform: [{ scale: 0.96 }] },
                  ]}
                >
                  <View style={styles.navIconWrapper}>
                    <Ionicons
                      name={iconName}
                      size={20}
                      color={isFocused ? activeColor : inactiveColor}
                    />
                    {showBadge && (
                      <View
                        style={[
                          styles.mobileTabBadgeDot,
                          { backgroundColor: activeColor },
                        ]}
                      />
                    )}
                  </View>
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.2}
                    style={[
                      styles.navLabel,
                      isTablet && styles.navLabelTablet,
                      {
                        color: isFocused ? activeColor : inactiveColor,
                        fontWeight: isFocused ? '700' : '500',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

function getIOSIcon(name: string, focused: boolean): keyof typeof Ionicons.glyphMap {
  if (name === 'Přehled') return focused ? 'grid' : 'grid-outline';
  if (name === 'Rozvrh') return focused ? 'calendar' : 'calendar-outline';
  if (name === 'Učebnice') return focused ? 'book' : 'book-outline';
  if (name === 'Úkoly') return focused ? 'checkmark-circle' : 'checkmark-circle-outline';
  return focused ? 'hourglass' : 'hourglass-outline';
}

function getAndroidIcon(name: string, focused: boolean): keyof typeof Ionicons.glyphMap {
  if (name === 'Přehled') return focused ? 'grid' : 'grid-outline';
  if (name === 'Rozvrh') return focused ? 'calendar-sharp' : 'calendar-outline';
  if (name === 'Učebnice') return focused ? 'book-sharp' : 'book-outline';
  if (name === 'Úkoly') return focused ? 'checkbox' : 'checkbox-outline';
  return focused ? 'timer-sharp' : 'timer-outline';
}

const styles = StyleSheet.create({
  // Moderní plovoucí safírový dock (Royal Blue Floating Dock)
  floatingContainer: {
    position: 'absolute',
    left: 14,
    right: 14,
    maxWidth: 540,
    alignSelf: 'center',
    zIndex: 99,
  },
  floatingBarWrap: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 10,
  },
  floatingBarGradient: {
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 6,
    overflow: 'hidden',
  },
  topGlossLine: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 1,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  navTabItem: {
    flex: 1,
    minHeight: 46,
    borderRadius: 16,
    paddingVertical: 4,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  navTabItemTablet: {
    flexDirection: 'row',
    gap: 7,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  navTabItemActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  navIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 22,
    position: 'relative',
  },
  mobileTabBadgeDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  navLabel: {
    fontSize: 10,
    letterSpacing: 0.1,
  },
  navLabelTablet: {
    fontSize: 12.5,
  },

  // Desktop Sidebar Styles
  desktopSidebar: {
    position: 'fixed' as any,
    top: 0,
    bottom: 0,
    left: 0,
    width: 248,
    height: '100%' as any,
    borderRightWidth: 1,
    zIndex: 99,
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  desktopBrandWrap: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 12,
  },
  desktopSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  desktopSearchText: {
    fontSize: 12.5,
    fontWeight: '500',
    flex: 1,
  },
  desktopThemeToggle: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  desktopLogoIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopBrandTextWrap: {
    flexDirection: 'column',
  },
  desktopBrandTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  desktopBrandSubtitle: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  desktopNavSection: {
    paddingHorizontal: 12,
    paddingTop: 4,
    gap: 4,
  },
  desktopSectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  desktopNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 11,
  },
  desktopNavLabel: {
    fontSize: 13.5,
    flex: 1,
  },
  desktopCountBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  desktopCountBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  desktopShortcutHint: {
    fontSize: 10.5,
    fontWeight: '600',
    opacity: 0.65,
  },
  desktopFooterCard: {
    marginHorizontal: 12,
    marginBottom: 16,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
  },
  desktopStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  desktopStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  desktopStatusText: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  desktopVersionText: {
    fontSize: 10.5,
    fontWeight: '500',
    paddingLeft: 15,
  },
});
