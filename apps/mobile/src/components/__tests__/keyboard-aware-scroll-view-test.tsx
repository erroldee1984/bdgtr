/**
 * Keyboard-aware scrolling: with the on-screen keyboard open, the field being
 * typed in stays visible (edge-to-edge Android no longer resizes the window).
 */
import { act, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Keyboard, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView, keyboardOverlap } from '@/components/keyboard-aware-scroll-view';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';

jest.mock('@/offline/offline-banner', () => ({ OfflineBanner: () => null }));

type Handler = (e: { endCoordinates: { screenY: number; height: number } }) => void;
type Measure = (cb: (x: number, y: number, w: number, h: number) => void) => void;

const listeners = new Map<string, Handler>();
beforeEach(() => {
  listeners.clear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, handler: Handler) => {
    listeners.set(event, handler);
    return { remove: () => listeners.get(event) === handler && listeners.delete(event) };
  }) as never);
});
afterEach(() => jest.restoreAllMocks());

/** The window is 800 tall; the scroll area fills it from y=0. */
async function setup(focusedInputTop: number | null) {
  const ref = createRef<ScrollViewInstance | null>();
  await render(
    <KeyboardAwareScrollView ref={ref} testID="scroll">
      <Text>Form</Text>
    </KeyboardAwareScrollView>,
  );
  // Views are mocked in Jest and share one measureInWindow; the only View measured here is the scroll area's.
  jest
    .spyOn((View as unknown as { prototype: { measureInWindow: Measure } }).prototype, 'measureInWindow')
    .mockImplementation((cb) => cb(0, 0, 360, 800));
  // Jest's ScrollView mock already has a shared scrollTo mock; spyOn hands back that one, so clear it.
  const scrollTo = jest
    .spyOn(ref.current!, 'scrollTo')
    .mockClear()
    .mockImplementation(() => {});
  jest
    .spyOn(TextInput.State, 'currentlyFocusedInput')
    .mockReturnValue(
      focusedInputTop === null ? (null as never) : ({ measureInWindow: ((cb) => cb(16, focusedInputTop, 328, 48)) as Measure } as never),
    );
  const paddingBottom = () => StyleSheet.flatten(screen.getByTestId('scroll').parent!.props.style).paddingBottom;
  return { scrollTo, paddingBottom };
}

const showKeyboard = (top: number) =>
  act(() => [...listeners].find(([e]) => e.endsWith('Show'))![1]({ endCoordinates: { screenY: top, height: 800 - top } }));
const hideKeyboard = () => act(() => [...listeners].find(([e]) => e.endsWith('Hide'))![1]({ endCoordinates: { screenY: 800, height: 0 } }));

describe('KeyboardAwareScrollView', () => {
  // Regression: on the phone the keyboard covered Add spend's Description field, so
  // you couldn't see what you typed. The scroll area now ends at the keyboard's top
  // and the focused field is scrolled up above it.
  it('the field being typed in is scrolled up above the keyboard', async () => {
    const { scrollTo, paddingBottom } = await setup(600); // field 600–648; keyboard from 450
    expect(paddingBottom()).toBe(0);
    await showKeyboard(450);
    expect(paddingBottom()).toBe(350);
    // 648 + 16 gap − 450 = 214 to scroll
    expect(scrollTo).toHaveBeenCalledWith({ y: 214, animated: true });
    await hideKeyboard();
    expect(paddingBottom()).toBe(0);
  });

  it("a field already above the keyboard isn't moved", async () => {
    const { scrollTo, paddingBottom } = await setup(100);
    await showKeyboard(450);
    expect(paddingBottom()).toBe(350);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('nothing focused: only the scroll area shrinks', async () => {
    const { scrollTo, paddingBottom } = await setup(null);
    await showKeyboard(450);
    expect(paddingBottom()).toBe(350);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('keyboardOverlap: only the covered part counts', () => {
    expect(keyboardOverlap(0, 800, 450)).toBe(350);
    expect(keyboardOverlap(100, 300, 450)).toBe(0);
    expect(keyboardOverlap(56, 700, 450.4)).toBe(306);
  });

  // Regression: every Screen-based form (Household, Invites, Categories, Budgets,
  // Fixed transactions, Spend filters) had the same covered-field problem.
  it('Screen forms make room for the keyboard too', async () => {
    jest
      .spyOn((View as unknown as { prototype: { measureInWindow: Measure } }).prototype, 'measureInWindow')
      .mockImplementation((cb) => cb(0, 0, 360, 800));
    await render(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        <Screen title="Household">
          <TextField label="Household name" value="" onChangeText={() => {}} />
        </Screen>
      </SafeAreaProvider>,
    );
    await showKeyboard(450);
    // Some ancestor of the field (the scroll area's container) ends at the keyboard's top.
    const paddings: unknown[] = [];
    for (let n = screen.getByText('Household name').parent; n; n = n.parent)
      paddings.push(StyleSheet.flatten(n.props.style)?.paddingBottom);
    expect(paddings).toContain(350);
  });
});
