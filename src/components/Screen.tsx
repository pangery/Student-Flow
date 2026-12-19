import type { PropsWithChildren } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { isIOS, isWeb, useResponsiveLayout } from '../theme/platform';
import { useAppTheme, spacing } from '../theme/theme';

export function Screen({
  children,
  onRefresh,
  refreshing = false,
}: PropsWithChildren<{ onRefresh?: () => void; refreshing?: boolean }>) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { isSidebar, isTablet, isMacOS } = useResponsiveLayout();

  return (
    <SafeAreaView
      style={[
        styles.safe,
        {
          backgroundColor: theme.background,
          paddingLeft: isSidebar ? 248 : 0,
        },
      ]}
      edges={['top', 'left', 'right']}
    >
      {/* Top draggable window bar region for macOS Electron */}
      {isSidebar && isMacOS && (
        <View
          style={
            {
              position: 'fixed' as any,
              top: 0,
              left: 0,
              right: 0,
              height: 34,
              zIndex: 120,
              WebkitAppRegion: 'drag',
            } as any
          }
          pointerEvents="none"
        />
      )}

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: isSidebar ? 32 : isTablet ? 24 : spacing.md,
            paddingTop: isSidebar ? 28 : isTablet ? 16 : spacing.xs,
            paddingBottom: isSidebar ? 44 : (isIOS || isWeb ? insets.bottom + 104 : insets.bottom + 84),
            maxWidth: isSidebar ? 1380 : isTablet ? 920 : 720,
            alignSelf: 'center',
            width: '100%',
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        removeClippedSubviews={Platform.OS === 'android'}
        overScrollMode={isIOS ? 'always' : 'never'}
        bounces={isIOS}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.isDark ? '#38BDF8' : '#2563EB'}
              colors={[theme.isDark ? '#38BDF8' : '#2563EB']}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
    gap: spacing.md,
  },
});
