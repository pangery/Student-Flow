import { useEffect, type PropsWithChildren } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isWeb, useResponsiveLayout } from '../theme/platform';
import { useAppTheme } from '../theme/theme';

export function BottomSheet({
  visible,
  onClose,
  children,
}: PropsWithChildren<{ visible: boolean; onClose: () => void }>) {
  const insets = useSafeAreaInsets();
  const { height, isSidebar, isTablet } = useResponsiveLayout();
  const theme = useAppTheme();
  const isCenteredDialog = isSidebar || isTablet;

  // Support Escape key on Desktop / Web
  useEffect(() => {
    if (!visible || !isWeb || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isCenteredDialog ? 'fade' : 'slide'}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[
          styles.overlay,
          isCenteredDialog ? styles.overlayCentered : styles.overlayBottom,
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Zavřít okno"
        />
        <View
          style={[
            styles.sheet,
            isCenteredDialog ? styles.sheetCentered : styles.sheetBottom,
            {
              maxHeight: isCenteredDialog
                ? Math.min(height - 64, 720)
                : height - insets.top - 16,
              paddingBottom: isCenteredDialog ? 20 : Math.max(insets.bottom, 16),
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  overlayBottom: {
    justifyContent: 'flex-end',
  },
  overlayCentered: {
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    width: '100%',
    flexShrink: 1,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    overflow: 'hidden',
  },
  sheetBottom: {
    maxWidth: 680,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  sheetCentered: {
    maxWidth: 560,
    borderRadius: 20,
    paddingTop: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    elevation: 16,
  },
});
