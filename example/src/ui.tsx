// Small building blocks in the docs site's style: pill buttons, soft cards,
// a code-block readout and the eye logo. See theme.ts for the palette.
import type { ComponentRef, ReactNode, RefObject } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GazePressable, GazeTarget } from 'react-native-gaze';
import {
  brandGradient,
  mono,
  radius,
  themedStyles,
  useColors,
  type Palette,
} from './theme';

/** The docs logo (an eye with a gradient iris), drawn with views. */
export function Logo({ size = 56 }: { size?: number }) {
  const colors = useColors();
  const styles = useStyles();
  const h = size * 0.62;
  const stroke = Math.max(2, size * 0.06);
  const iris = size * 0.34;
  return (
    <View
      style={{
        width: size,
        height: h,
        borderRadius: h / 2,
        padding: stroke,
        experimental_backgroundImage: brandGradient,
      }}
    >
      <View style={[styles.logoInner, { borderRadius: h / 2 }]}>
        <View
          style={[
            styles.logoIris,
            { width: iris, height: iris, borderRadius: iris / 2 },
          ]}
        >
          <View
            style={{
              width: iris * 0.38,
              height: iris * 0.38,
              borderRadius: iris,
              backgroundColor: colors.white,
            }}
          />
        </View>
      </View>
    </View>
  );
}

/**
 * A scrolling page with a title and a Back link, like a docs page. Without a
 * title it is a section inside the app's frame (Shell.tsx), whose top bar
 * shows the title.
 */
export function Page({
  title,
  onClose,
  scrollRef,
  children,
}: {
  title?: string;
  onClose?: () => void;
  /** To scroll the page from outside (a table of contents). */
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  children: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <ScrollView
      ref={scrollRef}
      style={styles.page}
      contentContainerStyle={[
        styles.pageContent,
        title === undefined && styles.pageContentInFrame,
      ]}
      indicatorStyle={colors.scrollIndicator}
    >
      {title !== undefined ? (
        <View style={styles.pageHeader}>
          {onClose ? (
            <GazePressable onPress={onClose} hitSlop={12} style={styles.back}>
              <Text style={styles.backText}>‹ Back</Text>
            </GazePressable>
          ) : null}
          <Text style={styles.h1}>{title}</Text>
        </View>
      ) : null}
      {children}
    </ScrollView>
  );
}

export function Button({
  label,
  onPress,
  variant = 'brand',
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'brand' | 'alt' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <GazePressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'brand' && styles.buttonBrand,
        variant === 'alt' && styles.buttonAlt,
        variant === 'danger' && styles.buttonDanger,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          variant === 'alt' && { color: colors.text1 },
          variant === 'danger' && { color: colors.red },
        ]}
      >
        {label}
      </Text>
    </GazePressable>
  );
}

/** A soft card, like the features grid on the docs home page. */
export function Card({
  title,
  icon,
  children,
  style,
}: {
  title?: string;
  icon?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.card, style]}>
      {icon ? (
        <View style={styles.icon}>
          <Text style={styles.iconText}>{icon}</Text>
        </View>
      ) : null}
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function H2({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.h2}>{children}</Text>;
}

export function Body({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.body}>{children}</Text>;
}

export function Note({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.note}>{children}</Text>;
}

/** A tip/warning/danger callout, like VitePress custom containers. */
export function Callout({
  kind = 'tip',
  children,
}: {
  kind?: 'tip' | 'warning' | 'danger';
  children: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [border, bg] =
    kind === 'warning'
      ? [colors.yellow, colors.yellowSoft]
      : kind === 'danger'
        ? [colors.red, colors.redSoft]
        : [colors.brand1, colors.brandSoft];
  return (
    <View
      style={[styles.callout, { borderColor: border, backgroundColor: bg }]}
    >
      <Text style={styles.calloutText}>{children}</Text>
    </View>
  );
}

/** A small rounded label, like the docs' version badge. */
export function Badge({
  label,
  tone = 'brand',
}: {
  label: string;
  tone?: 'brand' | 'green' | 'yellow' | 'red' | 'muted';
}) {
  const colors = useColors();
  const styles = useStyles();
  const color =
    tone === 'green'
      ? colors.green
      : tone === 'yellow'
        ? colors.yellow
        : tone === 'red'
          ? colors.red
          : tone === 'muted'
            ? colors.text2
            : colors.brand1;
  const bg =
    tone === 'green'
      ? colors.greenSoft
      : tone === 'yellow'
        ? colors.yellowSoft
        : tone === 'red'
          ? colors.redSoft
          : tone === 'muted'
            ? colors.bgMute
            : colors.brandSoft;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

/** Monospace key/value lines on a code-block background. */
export function Readout({ rows }: { rows: [string, string][] }) {
  const styles = useStyles();
  return (
    <View style={styles.readout}>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.readoutRow}>
          <Text style={styles.readoutKey}>{k}</Text>
          <Text style={styles.readoutValue}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

export function SwitchRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <GazeTarget onSelect={() => onValueChange(!value)} radius={8}>
      <View style={styles.switchRow}>
        <Text style={[styles.body, styles.flex]}>{label}</Text>
        <Switch
          value={value}
          onValueChange={onValueChange}
          trackColor={{ true: colors.brand3, false: colors.bgMute }}
          thumbColor={colors.white}
          ios_backgroundColor={colors.bgMute}
        />
      </View>
    </GazeTarget>
  );
}

function makeUi(colors: Palette) {
  return StyleSheet.create({
    // Shared text styles for screens that lay out their own views.
    h1: {
      fontSize: 28,
      fontWeight: '700',
      color: colors.text1,
      letterSpacing: -0.4,
    },
    body: { fontSize: 15, lineHeight: 22, color: colors.text1 },
    note: { fontSize: 13, lineHeight: 19, color: colors.text2 },
    mono: { fontFamily: mono, fontSize: 12, color: colors.text2 },
  });
}

/** Shared text styles for the current theme. */
export const useUi = themedStyles(makeUi);

const useStyles = themedStyles((colors) => {
  const ui = makeUi(colors);
  return StyleSheet.create({
    logoInner: {
      flex: 1,
      backgroundColor: colors.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoIris: {
      experimental_backgroundImage: brandGradient,
      alignItems: 'center',
      justifyContent: 'center',
    },
    page: { flex: 1, backgroundColor: colors.bg },
    pageContent: {
      paddingTop: 64,
      paddingHorizontal: 20,
      paddingBottom: 48,
      gap: 12,
    },
    pageContentInFrame: { paddingTop: 20 },
    pageHeader: { gap: 6, marginBottom: 8 },
    back: { alignSelf: 'flex-start' },
    backText: { color: colors.brand1, fontSize: 15, fontWeight: '500' },
    h1: ui.h1,
    h2: {
      fontSize: 20,
      fontWeight: '600',
      color: colors.text1,
      marginTop: 20,
      paddingTop: 16,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
    },
    body: ui.body,
    note: ui.note,
    flex: { flex: 1 },
    button: {
      paddingVertical: 10,
      paddingHorizontal: 20,
      borderRadius: radius.pill,
      alignSelf: 'flex-start',
      borderWidth: 1,
    },
    buttonBrand: {
      backgroundColor: colors.brand3,
      borderColor: colors.brand3,
    },
    buttonAlt: { backgroundColor: colors.bgMute, borderColor: colors.border },
    buttonDanger: {
      backgroundColor: colors.redSoft,
      borderColor: 'transparent',
    },
    buttonText: { color: colors.white, fontSize: 14, fontWeight: '600' },
    pressed: { opacity: 0.75 },
    card: {
      backgroundColor: colors.bgSoft,
      borderRadius: radius.md,
      padding: 20,
      gap: 10,
    },
    icon: {
      width: 44,
      height: 44,
      borderRadius: 6,
      backgroundColor: colors.bgMute,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconText: { fontSize: 22 },
    cardTitle: { fontSize: 16, fontWeight: '600', color: colors.text1 },
    callout: {
      borderWidth: 1,
      borderRadius: radius.sm,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    calloutText: { fontSize: 14, lineHeight: 21, color: colors.text1 },
    badge: {
      alignSelf: 'flex-start',
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    badgeText: { fontSize: 12, fontWeight: '600' },
    readout: {
      backgroundColor: colors.bgAlt,
      borderRadius: radius.sm,
      paddingVertical: 12,
      paddingHorizontal: 16,
      gap: 4,
    },
    readoutRow: { flexDirection: 'row', gap: 12 },
    readoutKey: {
      fontFamily: mono,
      fontSize: 13,
      color: colors.brand1,
      width: 96,
    },
    readoutValue: {
      fontFamily: mono,
      fontSize: 13,
      color: colors.text1,
      flex: 1,
    },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  });
});
