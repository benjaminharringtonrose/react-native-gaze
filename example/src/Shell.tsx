// The app frame: a top bar with a menu button, and a drawer that slides in
// from the left with the app's sections. Built on React Native's Animated,
// so the example needs no navigation library.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GazePressable, GazeTargetGroup } from 'react-native-gaze';
import { radius, themedStyles, useColors } from './theme';
import { Logo } from './ui';

/** Space for the status bar / Dynamic Island above the top bar. */
export const TOP_INSET = 54;

export type DrawerItem = {
  key: string;
  label: string;
  icon: string;
  /** Shown under the label. */
  hint?: string;
  /** Opens full screen (with its own Back) instead of switching section. */
  opensScreen?: boolean;
  /** Opens the feature-flags drawer. */
  opensFlags?: boolean;
};

export type DrawerGroup = { title?: string; items: DrawerItem[] };

export function Shell({
  groups,
  active,
  onSelect,
  footer,
  flags,
  right,
  children,
}: {
  groups: DrawerGroup[];
  /** The key of the section on screen. */
  active: string;
  onSelect: (key: string) => void;
  /** Bottom of the menu: version, links. */
  footer?: ReactNode;
  /** Contents of the feature-flags drawer (from the right). */
  flags?: ReactNode;
  /** Small element in the top bar, left of the flags button (a badge). */
  right?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [menuOpen, setMenuOpen] = useState(false);
  const [flagsOpen, setFlagsOpen] = useState(false);

  const title =
    groups.flatMap((g) => g.items).find((i) => i.key === active)?.label ?? '';

  return (
    <View style={styles.root}>
      <StatusBar barStyle={colors.statusBar} />
      <GazeTargetGroup disabled={menuOpen || flagsOpen}>
        <View style={styles.topBar}>
          <GazePressable
            accessibilityRole="button"
            accessibilityLabel="Open menu"
            onPress={() => setMenuOpen(true)}
            hitSlop={10}
            style={({ pressed }) => [
              styles.menuButton,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
          </GazePressable>
          <Text style={styles.topTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.topRight}>{right}</View>
          {flags ? (
            <GazePressable
              accessibilityRole="button"
              accessibilityLabel="Open feature flags"
              onPress={() => setFlagsOpen(true)}
              hitSlop={10}
              style={({ pressed }) => [
                styles.menuButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.flagIcon}>⚑</Text>
            </GazePressable>
          ) : null}
        </View>
        {/* Under an open drawer the screen can't take the gaze. */}
        <View style={styles.body}>{children}</View>
      </GazeTargetGroup>

      <SideDrawer
        side="left"
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
      >
        <View style={styles.brand}>
          <Logo size={44} />
          <Text style={styles.brandName}>react-native-gaze</Text>
        </View>
        {groups.map((group, gi) => (
          <View key={gi} style={styles.group}>
            {group.title ? (
              <Text style={styles.groupTitle}>{group.title}</Text>
            ) : null}
            {group.items.map((item) => {
              const selected =
                item.key === active && !item.opensScreen && !item.opensFlags;
              return (
                <GazePressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setMenuOpen(false);
                    if (item.opensFlags) setFlagsOpen(true);
                    else onSelect(item.key);
                  }}
                  style={({ pressed }) => [
                    styles.item,
                    selected && styles.itemSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.itemIcon}>{item.icon}</Text>
                  <View style={styles.itemTextBox}>
                    <Text
                      style={[
                        styles.itemLabel,
                        selected && styles.itemLabelSelected,
                      ]}
                    >
                      {item.label}
                    </Text>
                    {item.hint ? (
                      <Text style={styles.itemHint}>{item.hint}</Text>
                    ) : null}
                  </View>
                  {item.opensScreen || item.opensFlags ? (
                    <Text style={styles.chevron}>›</Text>
                  ) : null}
                </GazePressable>
              );
            })}
          </View>
        ))}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </SideDrawer>

      {flags ? (
        <SideDrawer
          side="right"
          open={flagsOpen}
          onClose={() => setFlagsOpen(false)}
        >
          <View style={styles.flagsHeader}>
            <Text style={styles.flagsTitle}>Feature flags</Text>
            <GazePressable
              accessibilityRole="button"
              accessibilityLabel="Close feature flags"
              onPress={() => setFlagsOpen(false)}
              hitSlop={12}
            >
              <Text style={styles.close}>Done</Text>
            </GazePressable>
          </View>
          {flags}
        </SideDrawer>
      ) : null}
    </View>
  );
}

/** A panel that slides in from one side over a dimmed backdrop. */
function SideDrawer({
  side,
  open,
  onClose,
  children,
}: {
  side: 'left' | 'right';
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(
    side === 'left' ? 320 : 360,
    Math.round(width * (side === 'left' ? 0.82 : 0.9))
  );
  const [visible, setVisible] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) setVisible(true);
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? 240 : 200,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !open) setVisible(false);
    });
  }, [open, progress]);

  // Android's back button closes the drawer first.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  if (!visible) return null;
  const hidden = side === 'left' ? -drawerWidth : drawerWidth;
  return (
    <View style={styles.overlay}>
      <Animated.View style={[styles.backdrop, { opacity: progress }]}>
        <Pressable
          style={styles.fill}
          accessibilityLabel="Close"
          onPress={onClose}
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.drawer,
          side === 'left' ? styles.drawerLeft : styles.drawerRight,
          {
            width: drawerWidth,
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [hidden, 0],
                }),
              },
            ],
          },
        ]}
      >
        <ScrollView
          contentContainerStyle={styles.drawerContent}
          indicatorStyle={colors.scrollIndicator}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    fill: { flex: 1 },
    pressed: { opacity: 0.6 },
    topBar: {
      paddingTop: TOP_INSET,
      paddingBottom: 10,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: colors.bg,
      borderBottomWidth: 0.5,
      borderBottomColor: colors.divider,
    },
    menuButton: {
      width: 36,
      height: 36,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      backgroundColor: colors.bgSoft,
    },
    menuLine: {
      width: 16,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.text1,
    },
    topTitle: {
      flex: 1,
      fontSize: 17,
      fontWeight: '600',
      color: colors.text1,
    },
    topRight: { alignItems: 'flex-end' },
    body: { flex: 1 },
    overlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor:
        colors.scheme === 'light'
          ? 'rgba(0, 0, 0, 0.25)'
          : 'rgba(0, 0, 0, 0.55)',
    },
    drawer: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      backgroundColor: colors.bgSoft,
      borderColor: colors.divider,
    },
    drawerLeft: { left: 0, borderRightWidth: 0.5 },
    drawerRight: { right: 0, borderLeftWidth: 0.5 },
    flagIcon: { fontSize: 18, color: colors.text1 },
    flagsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
    },
    flagsTitle: { fontSize: 22, fontWeight: '700', color: colors.text1 },
    close: { fontSize: 16, fontWeight: '600', color: colors.brand1 },
    drawerContent: {
      paddingTop: TOP_INSET + 8,
      paddingHorizontal: 12,
      paddingBottom: 40,
      gap: 18,
    },
    brand: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 8,
      marginBottom: 4,
    },
    brandName: {
      fontSize: 18,
      fontWeight: '800',
      letterSpacing: -0.4,
      color: colors.brand1,
    },
    group: { gap: 2 },
    groupTitle: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.text3,
      paddingHorizontal: 12,
      marginBottom: 4,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: radius.md,
    },
    itemSelected: { backgroundColor: colors.brandSoft },
    itemIcon: { fontSize: 20, width: 28, textAlign: 'center' },
    itemTextBox: { flex: 1, gap: 1 },
    itemLabel: { fontSize: 16, fontWeight: '500', color: colors.text1 },
    itemLabelSelected: { color: colors.brand1, fontWeight: '600' },
    itemHint: { fontSize: 12, color: colors.text2 },
    chevron: { fontSize: 22, color: colors.text3 },
    footer: {
      marginTop: 8,
      paddingTop: 16,
      paddingHorizontal: 12,
      borderTopWidth: 0.5,
      borderTopColor: colors.divider,
      gap: 12,
    },
  })
);
