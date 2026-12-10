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
  type GestureResponderEvent,
} from 'react-native';
import { radius, themedStyles, useColors } from './theme';
import { Logo } from './ui';

type TouchHandler = (event: GestureResponderEvent) => void;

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
};

export type DrawerGroup = { title?: string; items: DrawerItem[] };

export function Shell({
  groups,
  active,
  onSelect,
  footer,
  onTouch,
  right,
  children,
}: {
  groups: DrawerGroup[];
  /** The key of the section on screen. */
  active: string;
  onSelect: (key: string) => void;
  /** Bottom of the drawer: version, links. */
  footer?: ReactNode;
  onTouch?: TouchHandler;
  /** Small element at the right end of the top bar (a status badge). */
  right?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(320, Math.round(width * 0.82));
  const [open, setOpen] = useState(false);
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
      setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const title =
    groups.flatMap((g) => g.items).find((i) => i.key === active)?.label ?? '';

  return (
    <View style={styles.root}>
      <StatusBar barStyle={colors.statusBar} />
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open menu"
          onPressIn={onTouch}
          onPress={() => setOpen(true)}
          hitSlop={10}
          style={({ pressed }) => [
            styles.menuButton,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.menuLine} />
          <View style={styles.menuLine} />
          <View style={styles.menuLine} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.topRight}>{right}</View>
      </View>

      <View style={styles.body}>{children}</View>

      {visible ? (
        <View style={styles.overlay}>
          <Animated.View
            style={[
              styles.backdrop,
              {
                opacity: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 1],
                }),
              },
            ]}
          >
            <Pressable
              style={styles.fill}
              accessibilityLabel="Close menu"
              onPress={() => setOpen(false)}
            />
          </Animated.View>
          <Animated.View
            style={[
              styles.drawer,
              {
                width: drawerWidth,
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-drawerWidth, 0],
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
                    const selected = item.key === active && !item.opensScreen;
                    return (
                      <Pressable
                        key={item.key}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPressIn={onTouch}
                        onPress={() => {
                          setOpen(false);
                          onSelect(item.key);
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
                        {item.opensScreen ? (
                          <Text style={styles.chevron}>›</Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              {footer ? <View style={styles.footer}>{footer}</View> : null}
            </ScrollView>
          </Animated.View>
        </View>
      ) : null}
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
      left: 0,
      backgroundColor: colors.bgSoft,
      borderRightWidth: 0.5,
      borderRightColor: colors.divider,
    },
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
