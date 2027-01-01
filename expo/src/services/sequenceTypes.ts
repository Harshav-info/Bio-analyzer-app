export type SequenceType = 'DNA' | 'RNA' | 'Protein';

export interface SequenceTypeMeta {
  label: string;
  inputLabel: string;
  placeholder: string;
  alignedPlaceholder: string;
  allowedChars: string;
  emptyError: string;
  invalidError: string;
  alignedInvalidError: string;
  unit: 'bp' | 'nt' | 'aa';
}

export const SEQUENCE_TYPE_META: Record<SequenceType, SequenceTypeMeta> = {
  DNA: {
    label: 'DNA',
    inputLabel: 'DNA Sequence',
    placeholder: 'e.g. ATGCGCATTAGC…',
    alignedPlaceholder: 'e.g. ATGCGCAT-AGC…',
    allowedChars: 'A, T, G, C',
    emptyError: 'Enter a DNA sequence',
    invalidError: 'Only A, T, G, C characters allowed',
    alignedInvalidError: 'Only A, T, G, C, and - gap characters allowed',
    unit: 'bp',
  },
  RNA: {
    label: 'RNA',
    inputLabel: 'RNA Sequence',
    placeholder: 'e.g. AUGCGCAUUAGC…',
    alignedPlaceholder: 'e.g. AUGCGCAU-AGC…',
    allowedChars: 'A, U, G, C',
    emptyError: 'Enter an RNA sequence',
    invalidError: 'Only A, U, G, C characters allowed',
    alignedInvalidError: 'Only A, U, G, C, and - gap characters allowed',
    unit: 'nt',
  },
  Protein: {
    label: 'Protein',
    inputLabel: 'Protein Sequence',
    placeholder: 'e.g. MVLSPADKTNVK…',
    alignedPlaceholder: 'e.g. MVLSPADK-NVK…',
    allowedChars: '20 standard amino acids (ACDEFGHIKLMNPQRSTVWY)',
    emptyError: 'Enter a protein sequence',
    invalidError: 'Only standard 1-letter amino acid symbols (ACDEFGHIKLMNPQRSTVWY) allowed',
    alignedInvalidError: 'Only standard 1-letter amino acid symbols (ACDEFGHIKLMNPQRSTVWY) and - gap characters allowed',
    unit: 'aa',
  },
};

export const RNA_COMP: Record<string, string> = {
  A: 'U',
  U: 'A',
  G: 'C',
  C: 'G',
};

// Anhydrous rNMP residue masses (Da); -61.96 Da adjusts linear 5'-OH/3'-OH ends.
export const RNA_MW_TABLE: Record<string, number> = {
  A: 329.21,
  U: 306.17,
  G: 345.21,
  C: 305.18,
};

// Average amino acid residue masses (Da); +18.015 Da adds N-term H and C-term OH.
export const AA_MW_TABLE: Record<string, number> = {
  A: 71.0788,
  C: 103.1388,
  D: 115.0886,
  E: 129.1155,
  F: 147.1766,
  G: 57.0519,
  H: 137.1411,
  I: 113.1594,
  K: 128.1741,
  L: 113.1594,
  M: 131.1926,
  N: 114.1038,
  P: 97.1167,
  Q: 128.1307,
  R: 156.1875,
  S: 87.0782,
  T: 101.1051,
  V: 99.1326,
  W: 186.2132,
  Y: 163.176,
};

const REGEX_BY_TYPE: Record<SequenceType, { plain: RegExp; aligned: RegExp; stripPlain: RegExp; stripAligned: RegExp }> = {
  DNA: {
    plain: /^[ATGCatgc\s]*$/,
    aligned: /^[ATGCatgc\-\s]*$/,
    stripPlain: /[^ATGC]/g,
    stripAligned: /[^ATGC\-]/g,
  },
  RNA: {
    plain: /^[AUGCaugc\s]*$/,
    aligned: /^[AUGCaugc\-\s]*$/,
    stripPlain: /[^AUGC]/g,
    stripAligned: /[^AUGC\-]/g,
  },
  Protein: {
    plain: /^[ACDEFGHIKLMNPQRSTVWYacdefghiklmnpqrstvwy\s]*$/,
    aligned: /^[ACDEFGHIKLMNPQRSTVWYacdefghiklmnpqrstvwy\-\s]*$/,
    stripPlain: /[^ACDEFGHIKLMNPQRSTVWY]/g,
    stripAligned: /[^ACDEFGHIKLMNPQRSTVWY\-]/g,
  },
};

export function validateSequenceByType(seq: string, seqType: SequenceType, allowGaps = false): boolean {
  const rules = REGEX_BY_TYPE[seqType];
  return (allowGaps ? rules.aligned : rules.plain).test(seq);
}

export function cleanSequenceByType(seq: string, seqType: SequenceType, allowGaps = false): string {
  const rules = REGEX_BY_TYPE[seqType];
  return seq.toUpperCase().replace(allowGaps ? rules.stripAligned : rules.stripPlain, '');
}

export function getSequenceValidationError(seq: string, seqType: SequenceType, allowGaps = false): string {
  if (!seq.trim()) return '';
  if (validateSequenceByType(seq, seqType, allowGaps)) return '';
  const meta = SEQUENCE_TYPE_META[seqType];
  return allowGaps ? meta.alignedInvalidError : meta.invalidError;
}

export function rnaCodonToDna(codon: string): string {
  return codon.replace(/U/g, 'T');
}
