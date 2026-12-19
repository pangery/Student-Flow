import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isIOS } from '../theme/platform';
import { radius, spacing, useAppTheme, useThemeMode } from '../theme/theme';

type Props = {
  onComplete: () => void;
  onLogin: () => void;
};

const slides: Array<{
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accentLight: string;
  accentDark: string;
}> = [
  {
    id: '1',
    badge: 'UNICORN UNIVERSITY',
    title: 'Vítej ve StudentFlow',
    subtitle: 'Tvůj čistý multiplatformní asistent pro studium na Unicorn University.',
    icon: 'school-outline',
    accentLight: '#2563EB',
    accentDark: '#38BDF8',
  },
  {
    id: '2',
    badge: 'ROZVRH & POVINNOSTI',
    title: 'Měj přehled o každém dni',
    subtitle: 'Aktuální denní i týdenní rozvrh, termíny úkolů, zkoušky a offline učebnice uuBookKit.',
    icon: 'calendar-outline',
    accentLight: '#0284C7',
    accentDark: '#38BDF8',
  },
  {
    id: '3',
    badge: 'PLUS4U INTEGRACE',
    title: 'Připoj svůj školní účet',
    subtitle: 'Zabezpečené přihlášení přes Plus4U OIDC nebo okamžité vyzkoušení s ukázkovými daty.',
    icon: 'shield-checkmark-outline',
    accentLight: '#7C3AED',
    accentDark: '#C084FC',
  },
];

export function OnboardingScreen({ onComplete, onLogin }: Props) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { mode: themeMode, cycleMode } = useThemeMode();
  const [currentSlide, setCurrentSlide] = useState(0);

  const isLast = currentSlide === slides.length - 1;
  const slide = slides[currentSlide] ?? slides[0]!;
  const accent = isDark ? slide.accentDark : slide.accentLight;

  const handleNext = () => {
    if (isLast) {
      onComplete();
    } else {
      setCurrentSlide((prev) => prev + 1);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.logoRow}>
            <View
              style={[
                styles.logoBadge,
                { backgroundColor: isDark ? '#0284C7' : '#2563EB' },
              ]}
            >
              <Ionicons name="school" size={14} color="#FFFFFF" />
            </View>
            <Text style={[styles.logoText, { color: theme.text }]}>StudentFlow</Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={cycleMode}
              accessibilityRole="button"
              accessibilityLabel="Přepnout vzhled"
              style={({ pressed }) => [
                styles.themeBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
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
                size={15}
                color={theme.text}
              />
            </Pressable>

            {!isLast && (
              <Pressable
                onPress={onComplete}
                style={({ pressed }) => [
                  styles.skipButton,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={[styles.skipText, { color: theme.secondary }]}>Přeskočit</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Main Slide Card */}
        <View style={styles.cardContainer}>
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                shadowColor: theme.cardShadow,
                shadowOpacity: theme.cardShadowOpacity,
              },
            ]}
          >
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: isDark ? `${accent}1F` : `${accent}14`,
                  borderColor: isDark ? `${accent}40` : `${accent}30`,
                },
              ]}
            >
              <Ionicons name={slide.icon} size={38} color={accent} />
            </View>
            <View
              style={[
                styles.badgePill,
                {
                  backgroundColor: isDark ? `${accent}1A` : `${accent}12`,
                  borderColor: isDark ? `${accent}38` : `${accent}28`,
                },
              ]}
            >
              <Text style={[styles.badgeText, { color: accent }]}>{slide.badge}</Text>
            </View>
            <Text style={[styles.title, { color: theme.text }]}>{slide.title}</Text>
            <Text style={[styles.subtitle, { color: theme.secondary }]}>
              {slide.subtitle}
            </Text>
          </View>
        </View>

        {/* Pagination Dots */}
        <View style={styles.pagination}>
          {slides.map((_, idx) => (
            <Pressable
              key={idx}
              onPress={() => setCurrentSlide(idx)}
              style={[
                styles.dot,
                currentSlide === idx
                  ? [styles.activeDot, { backgroundColor: accent }]
                  : [
                      styles.inactiveDot,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.16)'
                          : '#CBD5E1',
                      },
                    ],
              ]}
            />
          ))}
        </View>

        {/* Bottom Action Buttons */}
        <View style={styles.bottomActions}>
          {isLast ? (
            <>
              <Pressable
                style={({ pressed }) => [
                  styles.loginPrimaryButton,
                  { backgroundColor: isDark ? '#2563EB' : '#0F172A' },
                  pressed && { opacity: 0.85 },
                ]}
                onPress={onLogin}
              >
                <Ionicons
                  name={isIOS ? 'key-outline' : 'lock-open-outline'}
                  size={17}
                  color="#FFFFFF"
                />
                <Text style={styles.loginPrimaryText}>Přihlásit přes Plus4U</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && { opacity: 0.7 },
                ]}
                onPress={onComplete}
              >
                <Text style={[styles.secondaryText, { color: theme.secondary }]}>
                  Pokračovat bez přihlášení
                </Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={({ pressed }) => [
                styles.nextButton,
                { backgroundColor: isDark ? '#2563EB' : '#0F172A' },
                pressed && { opacity: 0.85 },
              ]}
              onPress={handleNext}
            >
              <Text style={styles.nextButtonText}>Pokračovat</Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    gap: 20,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  logoBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  themeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  skipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  cardContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  card: {
    borderRadius: radius.large,
    padding: spacing.xl,
    gap: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
    minHeight: 320,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  badgePill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    fontSize: isIOS ? 25 : 23,
    fontWeight: isIOS ? '800' : '700',
    textAlign: 'center',
    marginTop: 2,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: spacing.xs,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.sm,
  },
  dot: {
    height: 7,
    borderRadius: 3.5,
  },
  activeDot: {
    width: 22,
  },
  inactiveDot: {
    width: 7,
  },
  bottomActions: {
    gap: 10,
    paddingBottom: spacing.sm,
  },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  loginPrimaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
  },
  loginPrimaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  secondaryText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
