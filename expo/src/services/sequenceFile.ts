import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { type SequenceType } from './sequenceTypes';

export const SUPPORTED_SEQUENCE_EXTENSIONS = ['.fasta', '.fa', '.fna', '.faa', '.txt'] as const;
export const MAX_SEQUENCE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_SEQUENCE_LENGTH = 500_000; // 500,000 residues/bp

export type DetectedSequenceType = SequenceType | 'Ambiguous' | 'Invalid';

export interface SequenceFileRecord {
  id: string;
  description: string;
  sequence: string;
  length: number;
  detectedType: DetectedSequenceType;
  invalidChars: string[];
}

export interface ParsedSequenceFileResult {
  fileName: string;
  extension: string;
  isFasta: boolean;
  records: SequenceFileRecord[];
}

const DNA_IUPAC = new Set(['A', 'T', 'G', 'C', 'N', 'R', 'Y', 'S', 'W', 'K', 'M', 'B', 'D', 'H', 'V']);
const RNA_IUPAC = new Set(['A', 'U', 'G', 'C', 'N', 'R', 'Y', 'S', 'W', 'K', 'M', 'B', 'D', 'H', 'V']);
const SHARED_NUCLEIC_NO_TU = new Set(['A', 'C', 'G', 'N', 'R', 'Y', 'S', 'W', 'K', 'M', 'B', 'D', 'H', 'V']);
const PROTEIN_ALPHA = new Set([
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'V', 'W', 'X', 'Y', 'Z', '*',
]);
const PROTEIN_ONLY_CHARS = new Set(['E', 'F', 'I', 'L', 'P', 'Q', 'Z', 'X', '*']);

export function getFileExtension(fileName: string): string {
  const lower = fileName.trim().toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot === -1 ? '' : lower.slice(dot);
}

export function isSupportedSequenceExtension(fileName: string): boolean {
  const ext = getFileExtension(fileName);
  return (SUPPORTED_SEQUENCE_EXTENSIONS as readonly string[]).includes(ext);
}

export function detectSequenceType(
  sequence: string,
  fileName = '',
  allowGaps = false
): { detectedType: DetectedSequenceType; invalidChars: string[] } {
  const chars = new Set<string>();
  for (let i = 0; i < sequence.length; i++) {
    const ch = sequence[i];
    if (allowGaps && ch === '-') continue;
    chars.add(ch);
  }

  if (chars.size === 0) {
    return { detectedType: 'Invalid', invalidChars: [] };
  }

  const ext = getFileExtension(fileName);
  const allChars = [...chars];

  const allProtein = allChars.every((c) => PROTEIN_ALPHA.has(c));
  const hasProteinOnly = allChars.some((c) => PROTEIN_ONLY_CHARS.has(c));
  const allDnaIupac = allChars.every((c) => DNA_IUPAC.has(c));
  const allRnaIupac = allChars.every((c) => RNA_IUPAC.has(c));
  const allSharedNoTU = allChars.every((c) => SHARED_NUCLEIC_NO_TU.has(c));

  const hasT = chars.has('T');
  const hasU = chars.has('U');

  if (hasProteinOnly && allProtein) {
    return { detectedType: 'Protein', invalidChars: [] };
  }
  if (hasU && !hasT && allRnaIupac) {
    return { detectedType: 'RNA', invalidChars: [] };
  }
  if (hasT && !hasU && allDnaIupac) {
    return { detectedType: 'DNA', invalidChars: [] };
  }
  if (allSharedNoTU) {
    if (ext === '.faa') {
      return { detectedType: 'Protein', invalidChars: [] };
    }
    return { detectedType: 'Ambiguous', invalidChars: [] };
  }
  if (allProtein && !(hasT && hasU)) {
    return { detectedType: 'Protein', invalidChars: [] };
  }

  const invalidChars = allChars.filter(
    (c) => !DNA_IUPAC.has(c) && !RNA_IUPAC.has(c) && !PROTEIN_ALPHA.has(c)
  );
  return {
    detectedType: 'Invalid',
    invalidChars: invalidChars.length > 0 ? invalidChars : allChars.filter((c) => c === 'T' || c === 'U'),
  };
}

export function parseSequenceFileContent(
  rawText: string,
  fileName: string,
  options?: { allowGaps?: boolean }
): ParsedSequenceFileResult {
  const allowGaps = Boolean(options?.allowGaps);
  const ext = getFileExtension(fileName);

  if (!isSupportedSequenceExtension(fileName)) {
    throw new Error(
      `Unsupported file format "${ext || '(none)'}". Supported formats: ${SUPPORTED_SEQUENCE_EXTENSIONS.join(', ')}.`
    );
  }

  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalized.trim()) {
    throw new Error('The selected file is empty.');
  }

  const fastaExts = new Set(['.fasta', '.fa', '.fna', '.faa']);
  const startsWithHeader = /^\s*>/.test(normalized);
  const isFasta = fastaExts.has(ext) || startsWithHeader;

  const records: SequenceFileRecord[] = [];

  if (isFasta) {
    const firstHeaderIdx = normalized.search(/^>/m);
    if (firstHeaderIdx === -1) {
      throw new Error(`Malformed FASTA file "${fileName}": missing ">" header line.`);
    }
    const preamble = normalized.slice(0, firstHeaderIdx).trim();
    if (preamble.length > 0) {
      throw new Error(`Malformed FASTA file "${fileName}": unexpected sequence text before the first ">" header.`);
    }

    const blocks = normalized.slice(firstHeaderIdx).split(/^>/m).filter((b) => b.trim().length > 0);
    for (const block of blocks) {
      const lines = block.split('\n');
      const header = lines[0].trim();
      if (!header) {
        throw new Error(`Malformed FASTA file "${fileName}": empty ">" header line.`);
      }
      const spaceIdx = header.search(/\s/);
      const id = spaceIdx === -1 ? header : header.slice(0, spaceIdx);
      const description = spaceIdx === -1 ? '' : header.slice(spaceIdx + 1).trim();
      const sequence = lines.slice(1).join('').replace(/\s+/g, '').toUpperCase();
      if (!sequence) {
        throw new Error(`Malformed FASTA record ">${id}": no sequence data found under header.`);
      }
      if (sequence.length > MAX_SEQUENCE_LENGTH) {
        throw new Error(
          `Sequence ">${id}" is too long (${sequence.length.toLocaleString()} chars). Maximum supported length is ${MAX_SEQUENCE_LENGTH.toLocaleString()}.`
        );
      }
      const { detectedType, invalidChars } = detectSequenceType(sequence, fileName, allowGaps);
      records.push({
        id,
        description,
        sequence,
        length: sequence.length,
        detectedType,
        invalidChars,
      });
    }
  } else {
    const sequence = normalized.replace(/\s+/g, '').toUpperCase();
    if (!sequence) {
      throw new Error('The selected text file contains no sequence characters.');
    }
    if (sequence.length > MAX_SEQUENCE_LENGTH) {
      throw new Error(
        `Sequence is too long (${sequence.length.toLocaleString()} chars). Maximum supported length is ${MAX_SEQUENCE_LENGTH.toLocaleString()}.`
      );
    }
    const { detectedType, invalidChars } = detectSequenceType(sequence, fileName, allowGaps);
    const baseName = fileName.replace(/\.[^.]+$/, '') || 'Uploaded_Sequence';
    records.push({
      id: baseName,
      description: 'Plain text sequence',
      sequence,
      length: sequence.length,
      detectedType,
      invalidChars,
    });
  }

  if (records.length === 0) {
    throw new Error(`No valid sequence records found in "${fileName}".`);
  }

  return {
    fileName,
    extension: ext,
    isFasta,
    records,
  };
}

export async function pickAndReadSequenceFile(): Promise<
  | { canceled: true }
  | { canceled: false; fileName: string; sizeBytes: number; rawText: string }
> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['text/*', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (res.canceled || !res.assets?.[0]) {
    return { canceled: true };
  }

  const asset = res.assets[0];
  const fileName = asset.name || 'sequence.txt';

  if (!isSupportedSequenceExtension(fileName)) {
    const ext = getFileExtension(fileName);
    throw new Error(
      `Unsupported file format "${ext || '(none)'}". Supported formats: ${SUPPORTED_SEQUENCE_EXTENSIONS.join(', ')}.`
    );
  }

  if (typeof asset.size === 'number' && asset.size > MAX_SEQUENCE_FILE_BYTES) {
    throw new Error(
      `File "${fileName}" is too large (${(asset.size / (1024 * 1024)).toFixed(2)} MB). Maximum allowed size is ${(MAX_SEQUENCE_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB.`
    );
  }

  let rawText = '';
  if (Platform.OS === 'web') {
    const webFile = (asset as { file?: { text?: () => Promise<string> } }).file;
    if (webFile && typeof webFile.text === 'function') {
      rawText = await webFile.text();
    } else {
      const resp = await fetch(asset.uri);
      rawText = await resp.text();
    }
  } else {
    const file = new File(asset.uri);
    rawText = await file.text();
  }

  const byteLen = rawText.length;
  if (byteLen > MAX_SEQUENCE_FILE_BYTES) {
    throw new Error(
      `File "${fileName}" exceeds the ${(MAX_SEQUENCE_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB size limit.`
    );
  }

  return {
    canceled: false,
    fileName,
    sizeBytes: asset.size ?? byteLen,
    rawText,
  };
}
