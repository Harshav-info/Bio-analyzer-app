import React from 'react';
import { Platform, Text } from 'react-native';

export type LucideIconName =
  | 'dashboard'
  | 'dna'
  | 'flask'
  | 'atom'
  | 'microscope'
  | 'activity'
  | 'scissors'
  | 'sliders'
  | 'scale'
  | 'fileText'
  | 'search'
  | 'gitBranch'
  | 'history'
  | 'user'
  | 'logOut'
  | 'help'
  | 'bot'
  | 'chevronDown'
  | 'chevronUp'
  | 'check'
  | 'close'
  | 'send'
  | 'upload'
  | 'download'
  | 'refresh'
  | 'play'
  | 'pause'
  | 'target'
  | 'hand'
  | 'camera'
  | 'alert'
  | 'info'
  | 'sparkles'
  | 'arrowRight'
  | 'barChart'
  | 'layers';

interface LucideIconProps {
  name: LucideIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

const NATIVE_GLYPHS: Record<LucideIconName, string> = {
  dashboard: '⊞',
  dna: '⧖',
  flask: '⚗',
  atom: '⚛',
  microscope: '⌖',
  activity: '∿',
  scissors: '✂',
  sliders: '⊟',
  scale: '⚖',
  fileText: '▤',
  search: '⌕',
  gitBranch: '⑂',
  history: '↺',
  user: '○',
  logOut: '⏻',
  help: '?',
  bot: '◈',
  chevronDown: '▾',
  chevronUp: '▴',
  check: '✓',
  close: '✕',
  send: '➤',
  upload: '↑',
  download: '↓',
  refresh: '↻',
  play: '▶',
  pause: '❚❚',
  target: '◎',
  hand: '✋',
  camera: '⊡',
  alert: '▲',
  info: 'i',
  sparkles: '✦',
  arrowRight: '→',
  barChart: '▥',
  layers: '◫',
};

type SvgNode = ['path' | 'circle' | 'rect' | 'line' | 'polyline', Record<string, string | number>];

const LUCIDE_NODES: Record<LucideIconName, SvgNode[]> = {
  dashboard: [
    ['rect', { x: 3, y: 3, width: 7, height: 9, rx: 1 }],
    ['rect', { x: 14, y: 3, width: 7, height: 5, rx: 1 }],
    ['rect', { x: 14, y: 12, width: 7, height: 9, rx: 1 }],
    ['rect', { x: 3, y: 16, width: 7, height: 5, rx: 1 }],
  ],
  dna: [
    ['path', { d: 'M2 15c6.667-6 13.333 0 20-6' }],
    ['path', { d: 'M9 22c1.798-1.998 2.518-3.995 2.807-5.993' }],
    ['path', { d: 'M15 2c-1.798 1.998-2.518 3.995-2.807 5.993' }],
    ['path', { d: 'M17 6l-2.5-2.5' }],
    ['path', { d: 'M14 8l-1-1' }],
    ['path', { d: 'M7 18l2.5 2.5' }],
    ['path', { d: 'M3.5 14.5l.5.5' }],
    ['path', { d: 'M20 9l.5.5' }],
    ['path', { d: 'M6.5 12.5l1 1' }],
    ['path', { d: 'M16.5 10.5l1 1' }],
    ['path', { d: 'M10 16l1.5 1.5' }],
  ],
  flask: [
    ['path', { d: 'M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2' }],
    ['path', { d: 'M8.5 2h7' }],
    ['path', { d: 'M7 16h10' }],
  ],
  atom: [
    ['circle', { cx: 12, cy: 12, r: 1 }],
    ['path', { d: 'M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z' }],
    ['path', { d: 'M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z' }],
  ],
  microscope: [
    ['path', { d: 'M6 18h8' }],
    ['path', { d: 'M3 22h18' }],
    ['path', { d: 'M14 22a7 7 0 1 0 0-14h-1' }],
    ['path', { d: 'M9 14h2' }],
    ['path', { d: 'M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z' }],
    ['path', { d: 'M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3' }],
  ],
  activity: [
    ['path', { d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2' }],
  ],
  scissors: [
    ['circle', { cx: 6, cy: 6, r: 3 }],
    ['path', { d: 'M8.12 8.12 12 12' }],
    ['path', { d: 'M20 4 8.12 15.88' }],
    ['circle', { cx: 6, cy: 18, r: 3 }],
    ['path', { d: 'M14.8 14.8 20 20' }],
  ],
  sliders: [
    ['line', { x1: 21, x2: 14, y1: 4, y2: 4 }],
    ['line', { x1: 10, x2: 3, y1: 4, y2: 4 }],
    ['line', { x1: 21, x2: 12, y1: 12, y2: 12 }],
    ['line', { x1: 8, x2: 3, y1: 12, y2: 12 }],
    ['line', { x1: 21, x2: 16, y1: 20, y2: 20 }],
    ['line', { x1: 12, x2: 3, y1: 20, y2: 20 }],
    ['line', { x1: 14, x2: 14, y1: 2, y2: 6 }],
    ['line', { x1: 8, x2: 8, y1: 10, y2: 14 }],
    ['line', { x1: 16, x2: 16, y1: 18, y2: 22 }],
  ],
  scale: [
    ['path', { d: 'm16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z' }],
    ['path', { d: 'm2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z' }],
    ['path', { d: 'M7 21h10' }],
    ['path', { d: 'M12 3v18' }],
    ['path', { d: 'M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2' }],
  ],
  fileText: [
    ['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }],
    ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }],
    ['path', { d: 'M10 9H8' }],
    ['path', { d: 'M16 13H8' }],
    ['path', { d: 'M16 17H8' }],
  ],
  search: [
    ['circle', { cx: 11, cy: 11, r: 8 }],
    ['path', { d: 'm21 21-4.3-4.3' }],
  ],
  gitBranch: [
    ['line', { x1: 6, x2: 6, y1: 3, y2: 15 }],
    ['circle', { cx: 18, cy: 6, r: 3 }],
    ['circle', { cx: 6, cy: 18, r: 3 }],
    ['path', { d: 'M18 9a9 9 0 0 1-9 9' }],
  ],
  history: [
    ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
    ['path', { d: 'M3 3v5h5' }],
    ['path', { d: 'M12 7v5l4 2' }],
  ],
  user: [
    ['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: 12, cy: 7, r: 4 }],
  ],
  logOut: [
    ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
    ['polyline', { points: '16 17 21 12 16 7' }],
    ['line', { x1: 21, x2: 9, y1: 12, y2: 12 }],
  ],
  help: [
    ['circle', { cx: 12, cy: 12, r: 10 }],
    ['path', { d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' }],
    ['path', { d: 'M12 17h.01' }],
  ],
  bot: [
    ['path', { d: 'M12 8V4H8' }],
    ['rect', { width: 16, height: 12, x: 4, y: 8, rx: 2 }],
    ['path', { d: 'M2 14h2' }],
    ['path', { d: 'M20 14h2' }],
    ['path', { d: 'M15 13v2' }],
    ['path', { d: 'M9 13v2' }],
  ],
  chevronDown: [['path', { d: 'm6 9 6 6 6-6' }]],
  chevronUp: [['path', { d: 'm18 15-6-6-6 6' }]],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  close: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
  send: [
    ['path', { d: 'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z' }],
    ['path', { d: 'm21.854 2.147-10.94 10.939' }],
  ],
  upload: [
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
    ['polyline', { points: '17 8 12 3 7 8' }],
    ['line', { x1: 12, x2: 12, y1: 3, y2: 15 }],
  ],
  download: [
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
    ['polyline', { points: '7 10 12 15 17 10' }],
    ['line', { x1: 12, x2: 12, y1: 15, y2: 3 }],
  ],
  refresh: [
    ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }],
    ['path', { d: 'M3 3v5h5' }],
  ],
  play: [['polygon' as any, { points: '6 3 20 12 6 21 6 3' }]],
  pause: [
    ['rect', { x: 14, y: 4, width: 4, height: 16, rx: 1 }],
    ['rect', { x: 6, y: 4, width: 4, height: 16, rx: 1 }],
  ],
  target: [
    ['circle', { cx: 12, cy: 12, r: 10 }],
    ['line', { x1: 22, x2: 18, y1: 12, y2: 12 }],
    ['line', { x1: 6, x2: 2, y1: 12, y2: 12 }],
    ['line', { x1: 12, x2: 12, y1: 6, y2: 2 }],
    ['line', { x1: 12, x2: 12, y1: 22, y2: 18 }],
  ],
  hand: [
    ['path', { d: 'M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2' }],
    ['path', { d: 'M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2' }],
    ['path', { d: 'M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8' }],
    ['path', { d: 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15' }],
  ],
  camera: [
    ['path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' }],
    ['circle', { cx: 12, cy: 13, r: 3 }],
  ],
  alert: [
    ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
    ['path', { d: 'M12 9v4' }],
    ['path', { d: 'M12 17h.01' }],
  ],
  info: [
    ['circle', { cx: 12, cy: 12, r: 10 }],
    ['path', { d: 'M12 16v-4' }],
    ['path', { d: 'M12 8h.01' }],
  ],
  sparkles: [
    ['path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }],
  ],
  arrowRight: [
    ['path', { d: 'M5 12h14' }],
    ['path', { d: 'm12 5 7 7-7 7' }],
  ],
  barChart: [
    ['line', { x1: 12, x2: 12, y1: 20, y2: 10 }],
    ['line', { x1: 18, x2: 18, y1: 20, y2: 4 }],
    ['line', { x1: 6, x2: 6, y1: 20, y2: 16 }],
  ],
  layers: [
    ['path', { d: 'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }],
    ['path', { d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }],
    ['path', { d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' }],
  ],
};

export function LucideIcon({
  name,
  size = 18,
  color = '#64748b',
  strokeWidth = 1.8,
}: LucideIconProps) {
  if (Platform.OS === 'web') {
    const nodes = LUCIDE_NODES[name] || LUCIDE_NODES.dna;
    return React.createElement(
      'svg',
      {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: color,
        strokeWidth,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        style: { display: 'block', flexShrink: 0 },
        'aria-hidden': true,
      },
      nodes.map(([tag, props], idx) => React.createElement(tag, { key: idx, ...props }))
    );
  }
  return (
    <Text style={{ fontSize: Math.max(12, size - 2), color, fontWeight: '600', lineHeight: size + 2 }}>
      {NATIVE_GLYPHS[name] || '•'}
    </Text>
  );
}
