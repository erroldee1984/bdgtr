import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Keyboard,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';

import { colors, spacing } from '@/theme/tokens';

/** Space kept between the focused field and the top of the keyboard. */
const GAP = spacing.lg;

/**
 * How far the keyboard (top at `keyboardTop`) covers a box from `top` to
 * `top + height`, all in window coordinates. 0 when it doesn't.
 */
export function keyboardOverlap(top: number, height: number, keyboardTop: number): number {
  return Math.max(0, Math.round(top + height - keyboardTop));
}

/**
 * A ScrollView that stays usable with the on-screen keyboard open.
 *
 * The Android app draws edge-to-edge (always, on this Expo SDK), so the window
 * no longer shrinks when the keyboard opens: the keyboard simply covers the
 * bottom of the screen. Here the scroll area shrinks by however much the keyboard covers
 * it, and the field being typed in is scrolled up above the keyboard.
 */
export function KeyboardAwareScrollView({
  ref,
  style,
  onScroll,
  children,
  ...props
}: ScrollViewProps & { ref?: Ref<ScrollViewInstance | null> }) {
  const outer = useRef<ViewInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const [overlap, setOverlap] = useState(0);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  useImperativeHandle(ref, () => scroll.current as ScrollViewInstance);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    // Android only sends the "Did" events.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e: KeyboardEvent) => {
      const top = e.endCoordinates.screenY;
      outer.current?.measureInWindow((_x, y, _w, h) => {
        setOverlap(keyboardOverlap(y, h, top));
        setKeyboardTop(top);
      });
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setOverlap(0);
      setKeyboardTop(null);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Once the scroll area has shrunk, bring the focused field above the keyboard.
  useEffect(() => {
    if (keyboardTop === null || overlap === 0) return;
    const input = TextInput.State.currentlyFocusedInput();
    if (!input) return;
    input.measureInWindow((_x, y, _w, h) => {
      const hidden = keyboardOverlap(y, h + GAP, keyboardTop);
      if (hidden > 0) scroll.current?.scrollTo({ y: scrollY.current + hidden, animated: true });
    });
  }, [overlap, keyboardTop]);

  return (
    <View ref={outer} style={[styles.outer, { paddingBottom: overlap }]}>
      <ScrollView
        ref={scroll}
        style={style}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        {...props}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
          onScroll?.(e);
        }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, backgroundColor: colors.bg },
});
