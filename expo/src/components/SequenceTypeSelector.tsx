import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { theme as C } from '../theme';
import { type SequenceType } from '../services/sequenceTypes';

interface SequenceTypeSelectorProps {
  value: SequenceType;
  options: readonly SequenceType[];
  onChange: (next: SequenceType) => void;
  testIDPrefix: string;
  note?: string;
}

export function SequenceTypeSelector({
  value,
  options,
  onChange,
  testIDPrefix,
  note,
}: SequenceTypeSelectorProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>SEQUENCE TYPE</Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
      <View style={styles.row} testID={`${testIDPrefix}-selector`}>
        {options.map((opt) => {
          const active = value === opt;
          return (
            <TouchableOpacity
              key={opt}
              testID={`${testIDPrefix}-${opt.toLowerCase()}`}
              style={[styles.pill, active && styles.pillActive]}
              onPress={() => onChange(opt)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 8,
  },
  label: {
    fontSize: 11,
    color: C.muted,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  note: {
    fontSize: 11,
    color: C.muted,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  pill: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  pillActive: {
    backgroundColor: C.accent,
    borderColor: C.accent,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
    color: C.text,
  },
  pillTextActive: {
    color: C.onAccent,
  },
});
