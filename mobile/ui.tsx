import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, G } from 'react-native-svg';
import type { LucideIcon } from 'lucide-react-native';

export const green = '#173f32',
  gold = '#f5cb72',
  ink = '#1c342a',
  muted = '#54675d',
  cream = '#faf8f1';
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' });
export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flow: { gap: 14 },
  h1: { fontFamily: serif, fontSize: 32, color: green, letterSpacing: -0.8 },
  h2: { fontFamily: serif, fontSize: 23, color: green },
  label: { fontSize: 12, letterSpacing: 1.35, fontWeight: '700', color: muted, textTransform: 'uppercase' },
  body: { fontSize: 16, lineHeight: 24, color: ink },
  meta: { fontSize: 14, lineHeight: 20, color: muted },
  input: {
    backgroundColor: 'white',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#becabe',
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 17,
    color: ink,
    minHeight: 50,
  },
  card: {
    padding: 17,
    borderRadius: 18,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#e0e5dc',
    gap: 10,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  warn: { fontSize: 15, lineHeight: 21, color: '#963918' },
});
export function Button({
  title,
  onPress,
  icon: Icon,
  kind = 'primary',
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  kind?: 'primary' | 'gold' | 'light' | 'bare';
  disabled?: boolean;
}) {
  const bg = { primary: green, gold, light: '#e6eee6', bare: 'transparent' }[kind];
  const color = kind === 'primary' ? 'white' : green;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        {
          backgroundColor: bg,
          minHeight: 48,
          paddingHorizontal: kind === 'bare' ? 3 : 16,
          paddingVertical: 10,
          borderRadius: 14,
          justifyContent: 'center',
          opacity: disabled ? 0.48 : pressed ? 0.7 : 1,
        },
      ]}
    >
      {Icon && <Icon color={color} size={19} />}
      <Text style={{ color, fontSize: 16, fontWeight: '600', flexShrink: 1 }}>{title}</Text>
    </Pressable>
  );
}

export function Hills() {
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', right: 0, bottom: 0, width: '100%', height: 124 }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 360 124" preserveAspectRatio="xMaxYMax slice">
        <Circle cx="298" cy="48" r="23" fill={gold} />
        <Path fill="#659377" d="M75 124 Q180 67 219 68 T360 29 V124Z" />
        <Path fill="#396e58" d="M95 124 Q210 25 360 93V124Z" />
        <Path fill="#254f40" d="M0 81 Q114 17 232 99 Q310 53 360 64V124H0Z" />
        <G stroke="#90b29a" strokeWidth="1.25" fill="none">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Path key={i} d={`M${119 + i * 36} 133 Q${253 + i * 15} ${67 + i * 4} 368 ${68 + i * 8}`} />
          ))}
        </G>
        <Path fill={green} d="M0 79 Q107 51 228 124H0Z" />
        <Path fill="#102f23" d="M254 83V62C222 63 244 21 255 31C260 11 288 55 259 62L260 83Z" />
      </Svg>
    </View>
  );
}
