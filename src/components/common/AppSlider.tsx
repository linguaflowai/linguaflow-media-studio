import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';

export interface AppSliderProps {
  style?: StyleProp<ViewStyle>;
  minimumValue?: number;
  maximumValue?: number;
  step?: number;
  value?: number;
  minimumTrackTintColor?: string;
  maximumTrackTintColor?: string;
  thumbTintColor?: string;
  disabled?: boolean;
  onValueChange?: (value: number) => void;
  onSlidingStart?: (value: number) => void;
  onSlidingComplete?: (value: number) => void;
}

export const AppSlider: React.FC<AppSliderProps> = ({
  style,
  minimumValue = 0,
  maximumValue = 1,
  step = 0,
  value = 0,
  minimumTrackTintColor = '#38BDF8',
  maximumTrackTintColor = '#334155',
  thumbTintColor = '#38BDF8',
  disabled = false,
  onValueChange,
  onSlidingStart,
  onSlidingComplete,
}) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const [internalValue, setInternalValue] = useState(value);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setInternalValue(value);
    }
  }, [value]);

  const clampAndStep = useCallback(
    (raw: number) => {
      const clamped = Math.min(maximumValue, Math.max(minimumValue, raw));
      if (step > 0) {
        const steps = Math.round((clamped - minimumValue) / step);
        const stepped = minimumValue + steps * step;
        return Number(
          Math.min(maximumValue, Math.max(minimumValue, stepped)).toFixed(6)
        );
      }
      return clamped;
    },
    [minimumValue, maximumValue, step]
  );

  const computeFromX = useCallback(
    (locationX: number) => {
      if (trackWidth <= 0 || maximumValue <= minimumValue) {
        return clampAndStep(minimumValue);
      }
      const ratio = Math.min(1, Math.max(0, locationX / trackWidth));
      const raw = minimumValue + ratio * (maximumValue - minimumValue);
      return clampAndStep(raw);
    },
    [trackWidth, minimumValue, maximumValue, clampAndStep]
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  const handleGrant = (e: GestureResponderEvent) => {
    if (disabled) return;
    isDraggingRef.current = true;
    const next = computeFromX(e.nativeEvent.locationX);
    setInternalValue(next);
    onSlidingStart?.(next);
    onValueChange?.(next);
  };

  const handleMove = (e: GestureResponderEvent) => {
    if (disabled || !isDraggingRef.current) return;
    const next = computeFromX(e.nativeEvent.locationX);
    setInternalValue(next);
    onValueChange?.(next);
  };

  const handleRelease = (e: GestureResponderEvent) => {
    if (disabled || !isDraggingRef.current) return;
    const next = computeFromX(e.nativeEvent.locationX);
    isDraggingRef.current = false;
    setInternalValue(next);
    onValueChange?.(next);
    onSlidingComplete?.(next);
  };

  const span = maximumValue - minimumValue;
  const fraction =
    span > 0
      ? Math.min(1, Math.max(0, (internalValue - minimumValue) / span))
      : 0;
  const thumbLeft = Math.max(0, Math.min(trackWidth - 18, fraction * trackWidth - 9));

  return (
    <View
      style={[styles.container, style, disabled && { opacity: 0.5 }]}
      onLayout={handleLayout}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={handleRelease}
    >
      <View
        pointerEvents="none"
        style={[styles.track, { backgroundColor: maximumTrackTintColor }]}
      >
        <View
          style={[
            styles.fill,
            {
              width: `${fraction * 100}%`,
              backgroundColor: minimumTrackTintColor,
            },
          ]}
        />
      </View>
      {trackWidth > 0 && (
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: thumbLeft,
              backgroundColor: thumbTintColor,
            },
          ]}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 36,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    elevation: 2,
  },
});

export default AppSlider;
