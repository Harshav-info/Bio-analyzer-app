import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { theme as C } from '../theme';
import { LucideIcon } from './LucideIcon';
import { type SequenceType } from '../services/sequenceTypes';
import {
  parseSequenceFileContent,
  pickAndReadSequenceFile,
  type ParsedSequenceFileResult,
  type SequenceFileRecord,
} from '../services/sequenceFile';

interface SequenceFileUploadProps {
  testIDPrefix: string;
  allowedTypes: readonly SequenceType[];
  allowGaps?: boolean;
  label?: string;
  onApplyRecord: (payload: {
    sequence: string;
    detectedType: SequenceType;
    fileName: string;
    recordId: string;
    length: number;
  }) => void;
  onClear?: () => void;
}

export function SequenceFileUpload({
  testIDPrefix,
  allowedTypes,
  allowGaps = false,
  label = 'Upload Sequence File',
  onApplyRecord,
  onClear,
}: SequenceFileUploadProps) {
  const [parsed, setParsed] = useState<ParsedSequenceFileResult | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [appliedNote, setAppliedNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const applyRecord = (file: ParsedSequenceFileResult, idx: number) => {
    const rec: SequenceFileRecord | undefined = file.records[idx];
    if (!rec) return;

    if (rec.detectedType === 'Invalid') {
      const bad = rec.invalidChars.slice(0, 6).join(', ');
      setError(
        `Record "${rec.id}" contains invalid or mixed characters${bad ? ` (${bad})` : ''}.`
      );
      return;
    }

    let targetType: SequenceType;
    let note = '';

    if (rec.detectedType === 'Ambiguous') {
      targetType = allowedTypes.includes('DNA') ? 'DNA' : allowedTypes[0];
      note = `Ambiguous A/C/G/N bases — loaded as ${targetType} (not auto-classified as Protein)`;
    } else if (!allowedTypes.includes(rec.detectedType)) {
      setError(
        `Detected ${rec.detectedType} sequence in "${rec.id}", which is not supported by this tool (requires ${allowedTypes.join(' or ')}).`
      );
      return;
    } else {
      targetType = rec.detectedType;
      note = `Detected: ${targetType}`;
    }

    setError('');
    setSelectedIdx(idx);
    setAppliedNote(note);
    onApplyRecord({
      sequence: rec.sequence,
      detectedType: targetType,
      fileName: file.fileName,
      recordId: rec.id,
      length: rec.length,
    });
  };

  const handleUpload = async () => {
    setBusy(true);
    setError('');
    try {
      const picked = await pickAndReadSequenceFile();
      if (picked.canceled || !('rawText' in picked)) {
        setBusy(false);
        return;
      }
      const parsedFile = parseSequenceFileContent(picked.rawText, picked.fileName, { allowGaps });
      setParsed(parsedFile);
      applyRecord(parsedFile, 0);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Could not read sequence file.';
      setError(msg);
      setParsed(null);
      setAppliedNote('');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    setParsed(null);
    setSelectedIdx(0);
    setAppliedNote('');
    setError('');
    onClear?.();
  };

  const activeRecord = parsed?.records[selectedIdx];

  return (
    <View style={styles.wrap}>
      <View style={styles.actionRow}>
        <TouchableOpacity
          testID={`${testIDPrefix}-button`}
          style={styles.uploadBtn}
          onPress={handleUpload}
          disabled={busy}
          activeOpacity={0.8}
        >
          <LucideIcon name="upload" size={14} color={C.accent} />
          <Text style={styles.uploadBtnText}>
            {busy ? 'Reading…' : parsed ? 'Replace File' : label}
          </Text>
        </TouchableOpacity>
        {parsed && (
          <TouchableOpacity
            testID={`${testIDPrefix}-clear`}
            style={styles.clearBtn}
            onPress={handleClear}
            activeOpacity={0.8}
          >
            <Text style={styles.clearBtnText}>Clear File</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.formatsHint}>.fasta · .fa · .fna · .faa · .txt</Text>
      </View>

      {parsed && activeRecord && !error && (
        <View testID={`${testIDPrefix}-meta`} style={styles.metaBox}>
          <Text style={styles.metaTitle} numberOfLines={1}>
            {parsed.fileName} · {activeRecord.length.toLocaleString()} {activeRecord.detectedType === 'Protein' ? 'aa' : 'bp/nt'}
          </Text>
          <Text style={styles.metaSub}>
            {appliedNote} · Record: {activeRecord.id}
          </Text>
        </View>
      )}

      {parsed && parsed.records.length > 1 && (
        <View style={styles.recordsWrap}>
          <Text style={styles.recordsLabel}>
            MULTI-RECORD FASTA ({parsed.records.length} records — select one):
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.recordsRow}>
              {parsed.records.map((rec, idx) => {
                const active = idx === selectedIdx;
                return (
                  <TouchableOpacity
                    key={`${rec.id}-${idx}`}
                    testID={`${testIDPrefix}-record-${idx}`}
                    style={[styles.recordChip, active && styles.recordChipActive]}
                    onPress={() => applyRecord(parsed, idx)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.recordChipText, active && styles.recordChipTextActive]} numberOfLines={1}>
                      {rec.id} ({rec.length} {rec.detectedType})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}

      {error ? (
        <Text testID={`${testIDPrefix}-error`} style={styles.errorText}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 10,
    gap: 6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.accent,
    backgroundColor: C.accentDim,
  },
  uploadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: C.accent,
  },
  clearBtn: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: C.muted,
  },
  formatsHint: {
    fontSize: 11,
    color: C.muted,
  },
  metaBox: {
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.borderBright,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  metaTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: C.text,
  },
  metaSub: {
    fontSize: 11,
    color: C.accent2,
    marginTop: 2,
  },
  recordsWrap: {
    gap: 4,
  },
  recordsLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: C.muted,
    letterSpacing: 0.5,
  },
  recordsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  recordChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
    maxWidth: 220,
  },
  recordChipActive: {
    borderColor: C.accent2,
    backgroundColor: C.accentDim,
  },
  recordChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: C.text,
  },
  recordChipTextActive: {
    color: C.accent2,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    color: C.warn,
  },
});
