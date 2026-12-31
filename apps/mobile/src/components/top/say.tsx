import { memo, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { flow } from '@/design/motion';

const TRAVEL = 9;

/** Words that change: the old ones lift out while the new ones rise in. The box is as wide as the new words. */
export const Say = memo(function Say({ text, style, containerStyle }: {
  text: string; style?: StyleProp<TextStyle>; containerStyle?: StyleProp<ViewStyle>;
}) {
  const [pair, setPair] = useState({ old: '', now: text });
  if (pair.now !== text) setPair({ old: pair.now, now: text });
  const x = useSharedValue(1);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    x.set(0);
    x.set(withSpring(1, flow.say));
  }, [text, x]);
  const came = useAnimatedStyle(() => ({ opacity: x.get(), transform: [{ translateY: TRAVEL * (1 - x.get()) }] }));
  const went = useAnimatedStyle(() => ({ opacity: 1 - x.get(), transform: [{ translateY: -TRAVEL * x.get() }] }));
  return (
    <View style={containerStyle}>
      <Animated.Text numberOfLines={1} style={[style, came]}>{pair.now}</Animated.Text>
      {pair.old !== '' && (
        <Animated.Text numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no" style={[style, styles.old, went]}>{pair.old}</Animated.Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({ old: { position: 'absolute', left: 0, top: 0 } });
