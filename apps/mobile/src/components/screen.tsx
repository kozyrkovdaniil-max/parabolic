import { type ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlowBackground } from '@/components/home/glow-background';
import { BackButton, T } from '@/design/primitives';
import { paper } from '@/design/paper-tokens';

/**
 * The frame every pushed screen shares: glow, round back control, large title, scrolling body.
 * `bare` drops the background and glow, for a screen that draws its own.
 * An empty `title` leaves the large title out, for a screen whose first block is its own header.
 */
export function Screen({ title, children, embedded = false, bare = false }: { title: string; children: ReactNode; embedded?: boolean; bare?: boolean }) {
  return (
    <SafeAreaView style={[styles.screen, bare && styles.bare]} edges={['top']}>
      {!bare && <GlowBackground />}
      <ScrollView contentContainerStyle={[styles.body, embedded && styles.embedded]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {!embedded && <BackButton />}
        {title ? <T v="display" c={paper.color.textPrimary} style={styles.title} accessibilityRole="header">{title}</T> : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper.color.bg },
  bare: { backgroundColor: 'transparent' },
  body: { paddingHorizontal: paper.space.lg, paddingBottom: 48, gap: paper.space.md },
  embedded: { paddingTop: 12, paddingBottom: 170 },
  title: { ...paper.type.headline, marginTop: 6, marginBottom: 6 },
});
