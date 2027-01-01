import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Animated, Easing, Modal, KeyboardAvoidingView,
  Platform, ActivityIndicator, Alert, Dimensions, Share, useWindowDimensions,
} from 'react-native';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import { AuthGate } from './src/auth/AuthGate';
import { SignOutButton } from './src/auth/SignOutButton';
import { theme as C } from './src/theme';
import { LucideIcon, type LucideIconName } from './src/components/LucideIcon';
import { DashboardView } from './src/components/DashboardView';
import { ScientificInsightsPanel } from './src/components/ScientificInsightsPanel';
import { SequenceTypeSelector } from './src/components/SequenceTypeSelector';
import { SequenceFileUpload } from './src/components/SequenceFileUpload';
import {
  parseSequenceFileContent,
  pickAndReadSequenceFile,
} from './src/services/sequenceFile';
import {
  sendHelixBotMessage,
  HelixBotApiError,
  type HelixBotHistoryTurn,
} from './src/services/helixbotApi';
import {
  type SequenceType,
  SEQUENCE_TYPE_META,
  RNA_COMP,
  RNA_MW_TABLE,
  AA_MW_TABLE,
  validateSequenceByType,
  cleanSequenceByType,
  getSequenceValidationError,
  rnaCodonToDna,
} from './src/services/sequenceTypes';
import {
  buildGCInsights,
  buildPrimerInsights,
  buildORFInsights,
  buildRestrictionInsights,
  buildRCInsights,
  buildTranslationInsights,
  buildCodonInsights,
  buildMotifInsights,
  buildAlignInsights,
  buildMWInsights,
  type ScientificInsightContent,
} from './src/services/scientificInsights';
import {
  requestStructuralMutation,
  MutationApiError,
  type MutateStructureResponse,
} from './src/services/mutationApi';
import {
  buildStructuralAnimationSequence,
  buildMultiFrameMutantHTML,
  clampFrameIndex,
  computeFrameIndexFromRatio,
  getNextPlaybackFrame,
} from './src/services/mutationAnimation';
import {
  saveCompletedMutationToSupabase,
  saveUnsuccessfulMutationToSupabase,
  fetchMutationHistoryPage,
  loadSavedMutationResult,
  deleteSavedMutationRecord,
  DEFAULT_HISTORY_PAGE_SIZE,
  type PersistedMutationRow,
} from './src/services/mutationPersistence';
import {
  detectLigandFormat,
  inspectProteinPdbForDocking,
  prepareDockingSession,
  scoreManualPose,
  optimizeManualPose,
  startAutomaticDocking,
  getDockingJob,
  cancelDockingJob,
  DebouncedPoseScorer,
  DockingApiError,
  type LigandFormat,
  type PdbDockingInspection,
  type DockingPrepareResponse,
  type DockingScoreResponse,
  type DockingOptimizeResponse,
  type DockingJobResponse,
  type DockedPose,
  type RigidBodyTransform,
} from './src/services/dockingApi';
import { buildInteractiveDockingHTML } from './src/services/dockingViewer';
import {
  BioAnalyzerContextProvider,
  useBioAnalyzerContext,
  DOCKING_SCIENTIFIC_GUARDRAIL,
  MUTANT_SCIENTIFIC_GUARDRAIL,
  type ToolKey,
} from './src/context/BioAnalyzerContext';
import {
  createInitialTimeline,
  markStructureUploaded,
  markStructureValidationFailed,
  markParamsSelected,
  markMutationRequestStarted,
  markMutationRequestSucceeded,
  markMutationRequestFailed,
  markMutationRequestCancelled,
  createCompletedHistoryRecord,
  createUnsuccessfulHistoryRecord,
  prependHistoryRecord,
  type MutationTimelineStage,
  type MutationHistoryRecord,
} from './src/services/mutationTimeline';

// ─── FILE READER (Expo SDK 58 File API + Web fallback) ───
async function readFileAsText(uri: string): Promise<string> {
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    return await res.text();
  }
  const file = new File(uri);
  return await file.text();
}

function showAlert(title: string, message?: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    return;
  }
  Alert.alert(title, message);
}

const { width: SW } = Dimensions.get('window');

const BASE_COLOR: Record<string, string> = {
  A: '#d97706', T: '#dc2626', U: '#dc2626', G: '#059669', C: '#0284c7',
};

const TABS = [
  { key: 'gc', label: 'GC Content', icon: 'GC', lucideIcon: 'barChart' as LucideIconName, testID: 'nav-gc-content' },
  { key: 'rc', label: 'RevComp', icon: 'RC', lucideIcon: 'refresh' as LucideIconName, testID: 'nav-reverse-complement' },
  { key: 'trans', label: 'Protein', icon: 'AA', lucideIcon: 'dna' as LucideIconName, testID: 'nav-protein-translation' },
  { key: 'align', label: 'Align', icon: 'AL', lucideIcon: 'layers' as LucideIconName, testID: 'nav-sequence-alignment' },
  { key: 're', label: 'Enzymes', icon: 'RE', lucideIcon: 'scissors' as LucideIconName, testID: 'nav-restriction-enzymes' },
  { key: 'orf', label: 'ORF', icon: 'ORF', lucideIcon: 'search' as LucideIconName, testID: 'nav-orf-finder' },
  { key: 'primer', label: 'Primer', icon: 'PR', lucideIcon: 'sliders' as LucideIconName, testID: 'nav-primer-designer' },
  { key: 'codon', label: 'Codon', icon: 'CD', lucideIcon: 'activity' as LucideIconName, testID: 'nav-codon-usage' },
  { key: 'mw', label: 'MW', icon: 'MW', lucideIcon: 'scale' as LucideIconName, testID: 'nav-molecular-weight' },
  { key: 'mutant', label: 'Mutant', icon: 'MT', lucideIcon: 'flask' as LucideIconName, testID: 'nav-mutant-viewer' },
  { key: 'dock', label: 'Docking', icon: 'DK', lucideIcon: 'target' as LucideIconName, testID: 'nav-ligand-docking' },
];

// Advanced tools shown in dropdown menu
const ADVANCED_TABS = [
  { key: 'fasta', label: 'FASTA Parser', icon: 'FA', lucideIcon: 'fileText' as LucideIconName, testID: 'nav-fasta-parser' },
  { key: 'pdb', label: '3D PDB Viewer', icon: '3D', lucideIcon: 'atom' as LucideIconName, testID: 'nav-pdb-viewer' },
  { key: 'motif', label: 'Motif Finder', icon: 'MF', lucideIcon: 'microscope' as LucideIconName, testID: 'nav-motif-finder' },
  { key: 'phylo', label: 'Phylogenetic Tree', icon: 'PH', lucideIcon: 'gitBranch' as LucideIconName, testID: 'nav-phylogenetic-tree' },
];

const CODON_TABLE: Record<string, string> = {
  TTT: 'Phe', TTC: 'Phe', TTA: 'Leu', TTG: 'Leu', CTT: 'Leu', CTC: 'Leu', CTA: 'Leu', CTG: 'Leu',
  ATT: 'Ile', ATC: 'Ile', ATA: 'Ile', ATG: 'Met', GTT: 'Val', GTC: 'Val', GTA: 'Val', GTG: 'Val',
  TCT: 'Ser', TCC: 'Ser', TCA: 'Ser', TCG: 'Ser', CCT: 'Pro', CCC: 'Pro', CCA: 'Pro', CCG: 'Pro',
  ACT: 'Thr', ACC: 'Thr', ACA: 'Thr', ACG: 'Thr', GCT: 'Ala', GCC: 'Ala', GCA: 'Ala', GCG: 'Ala',
  TAT: 'Tyr', TAC: 'Tyr', TAA: 'Stop', TAG: 'Stop', CAT: 'His', CAC: 'His', CAA: 'Gln', CAG: 'Gln',
  AAT: 'Asn', AAC: 'Asn', AAA: 'Lys', AAG: 'Lys', GAT: 'Asp', GAC: 'Asp', GAA: 'Glu', GAG: 'Glu',
  TGT: 'Cys', TGC: 'Cys', TGA: 'Stop', TGG: 'Trp', CGT: 'Arg', CGC: 'Arg', CGA: 'Arg', CGG: 'Arg',
  AGT: 'Ser', AGC: 'Ser', AGA: 'Arg', AGG: 'Arg', GGT: 'Gly', GGC: 'Gly', GGA: 'Gly', GGG: 'Gly',
};
const AA_COLOR: Record<string, string> = {
  Stop: '#ef5350', Met: '#f9a825', Phe: '#ab47bc', Leu: '#7e57c2', Ile: '#5c6bc0',
  Val: '#42a5f5', Ser: '#26c6da', Pro: '#26a69a', Thr: '#66bb6a', Ala: '#d4e157',
  Tyr: '#ffca28', His: '#ffa726', Gln: '#ff7043', Asn: '#8d6e63', Lys: '#78909c',
  Asp: '#ec407a', Glu: '#f06292', Cys: '#00e5c0', Trp: '#ffffff', Arg: '#80cbc4', Gly: '#b0bec5',
};
const ENZYMES = [
  { name: 'EcoRI', site: 'GAATTC', cut: 'G↓AATTC' },
  { name: 'BamHI', site: 'GGATCC', cut: 'G↓GATCC' },
  { name: 'HindIII', site: 'AAGCTT', cut: 'A↓AGCTT' },
  { name: 'NotI', site: 'GCGGCCGC', cut: 'GC↓GGCCGC' },
  { name: 'XhoI', site: 'CTCGAG', cut: 'C↓TCGAG' },
  { name: 'SalI', site: 'GTCGAC', cut: 'G↓TCGAC' },
  { name: 'ClaI', site: 'ATCGAT', cut: 'AT↓CGAT' },
  { name: 'SmaI', site: 'CCCGGG', cut: 'CCC↓GGG' },
  { name: 'KpnI', site: 'GGTACC', cut: 'GGTAC↓C' },
  { name: 'XbaI', site: 'TCTAGA', cut: 'T↓CTAGA' },
  { name: 'NcoI', site: 'CCATGG', cut: 'C↓CATGG' },
  { name: 'NheI', site: 'GCTAGC', cut: 'G↓CTAGC' },
  { name: 'PstI', site: 'CTGCAG', cut: 'CTGCA↓G' },
  { name: 'SphI', site: 'GCATGC', cut: 'GCATG↓C' },
  { name: 'MluI', site: 'ACGCGT', cut: 'A↓CGCGT' },
];
const MW_TABLE: Record<string, number> = { A: 313.21, T: 304.19, G: 329.21, C: 289.18 };
const AA_3D_COLOR: Record<string, [number, number, number]> = {
  ALA: [0.8, 0.8, 0.8], ARG: [0.0, 0.0, 1.0], ASN: [0.0, 1.0, 1.0], ASP: [1.0, 0.0, 0.0],
  CYS: [1.0, 1.0, 0.0], GLN: [0.0, 1.0, 0.8], GLU: [1.0, 0.2, 0.0], GLY: [0.9, 0.9, 0.9],
  HIS: [0.0, 0.5, 1.0], ILE: [0.0, 0.6, 0.0], LEU: [0.0, 0.6, 0.0], LYS: [0.3, 0.3, 1.0],
  MET: [1.0, 0.8, 0.0], PHE: [0.5, 0.0, 0.8], PRO: [1.0, 0.5, 0.0], SER: [1.0, 0.5, 0.5],
  THR: [1.0, 0.4, 0.3], TRP: [0.4, 0.0, 0.6], TYR: [0.0, 0.8, 0.4], VAL: [0.0, 0.5, 0.0],
};
const CHAIN_COLORS: [number, number, number][] = [
  [0.0, 0.9, 0.8], [1.0, 0.5, 0.0], [0.6, 0.4, 1.0], [1.0, 0.8, 0.0],
  [0.0, 0.7, 1.0], [0.9, 0.3, 0.3], [0.3, 0.9, 0.3], [0.9, 0.6, 0.9],
];
const TYPE_COLOR: Record<string, string> = {
  DNA: C.accent, RNA: C.gold, Protein: C.purple, Unknown: C.muted,
};

const cleanSeq = (s: string) => s.toUpperCase().replace(/[^ATGC]/g, '');
const validate = (s: string) => /^[ATGCatgc\s]*$/.test(s);
const COMP: Record<string, string> = { A: 'T', T: 'A', G: 'C', C: 'G' };

function useFade() {
  const anim = useRef(new Animated.Value(0)).current;
  const run = () => { anim.setValue(0); Animated.timing(anim, { toValue: 1, duration: 450, useNativeDriver: Platform.OS !== 'web' }).start(); };
  return { anim, run };
}

interface FastaSeq {
  id: string; description: string; sequence: string;
  length: number; gc: number; type: 'DNA' | 'RNA' | 'Protein' | 'Unknown';
}
function parseFasta(text: string): FastaSeq[] {
  const seqs: FastaSeq[] = [];
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstHeaderIdx = normalized.search(/^>/m);
  if (firstHeaderIdx === -1) return seqs;
  const body = normalized.slice(firstHeaderIdx);
  for (const block of body.split(/^>/m).filter(b => b.trim())) {
    const lines = block.trim().split('\n');
    const header = lines[0].trim();
    const si = header.indexOf(' ');
    const id = si === -1 ? header : header.slice(0, si);
    const description = si === -1 ? '' : header.slice(si + 1);
    const sequence = lines.slice(1).join('').replace(/\s/g, '').toUpperCase();
    if (!sequence) continue;
    const dna = new Set(['A', 'T', 'G', 'C', 'N', 'R', 'Y', 'S', 'W', 'K', 'M', 'B', 'D', 'H', 'V']);
    const rna = new Set(['A', 'U', 'G', 'C', 'N']);
    const pro = new Set(['A', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'V', 'W', 'Y', 'X', '*']);
    const chars = new Set(sequence.split(''));
    let type: FastaSeq['type'] = 'Unknown';
    if ([...chars].every(c => dna.has(c))) type = 'DNA';
    else if ([...chars].every(c => rna.has(c)) && chars.has('U')) type = 'RNA';
    else if ([...chars].every(c => pro.has(c))) type = 'Protein';
    const G = (sequence.match(/G/g) || []).length, Cb = (sequence.match(/C/g) || []).length;
    const gc = (type === 'DNA' || type === 'RNA') ? ((G + Cb) / sequence.length) * 100 : 0;
    seqs.push({ id, description, sequence, length: sequence.length, gc, type });
  }
  return seqs;
}

function computeFastaStats(seqs: FastaSeq[]) {
  const nucleic = seqs.filter(s => s.type === 'DNA' || s.type === 'RNA');
  return {
    total: seqs.length,
    dna: seqs.filter(s => s.type === 'DNA').length,
    rna: seqs.filter(s => s.type === 'RNA').length,
    protein: seqs.filter(s => s.type === 'Protein').length,
    avgLen: (seqs.reduce((a, s) => a + s.length, 0) / seqs.length).toFixed(0),
    maxLen: Math.max(...seqs.map(s => s.length)),
    minLen: Math.min(...seqs.map(s => s.length)),
    avgGC: nucleic.length > 0
      ? (nucleic.reduce((a, s) => a + s.gc, 0) / nucleic.length).toFixed(1)
      : '0.0',
    longest: seqs.reduce((a, s) => (s.length > a.length ? s : a)),
    shortest: seqs.reduce((a, s) => (s.length < a.length ? s : a)),
    gcBuckets: Array.from({ length: 5 }, (_, i) => ({
      label: `${i * 20}-${i * 20 + 20}%`,
      count: nucleic.filter(s =>
        i === 4 ? s.gc >= i * 20 && s.gc <= 100 : s.gc >= i * 20 && s.gc < (i + 1) * 20
      ).length,
    })),
  };
}

// ─── EXPORT HELPERS (React Native Share on mobile + Blob download on web) ───

function downloadWebFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function exportCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  try {
    const csv = [
      headers.map(h => `"${String(h).replace(/"/g, '""')}"`).join(','),
      ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    ].join('\n');
    if (Platform.OS === 'web') {
      downloadWebFile(filename, csv, 'text/csv;charset=utf-8;');
      return;
    }
    const shareObj = Platform.OS === 'ios'
      ? { title: filename, url: `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}` }
      : { title: filename, message: csv };
    await Share.share(shareObj, { dialogTitle: `Export ${filename}` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg !== 'The user did not share') {
      showAlert('Export Error', 'Could not export file.');
    }
  }
}

async function exportText(filename: string, content: string) {
  try {
    if (Platform.OS === 'web') {
      downloadWebFile(filename, content, 'text/plain;charset=utf-8;');
      return;
    }
    const shareObj = Platform.OS === 'ios'
      ? { title: filename, url: `data:text/plain;charset=utf-8,${encodeURIComponent(content)}` }
      : { title: filename, message: content };
    await Share.share(shareObj, { dialogTitle: `Export ${filename}` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg !== 'The user did not share') {
      showAlert('Export Error', 'Could not export file.');
    }
  }
}

// ─── SHARED UI COMPONENTS ───

function Card({ children, style, testID }: any) { return <View testID={testID} style={[styles.card, style]}>{children}</View>; }
function Pill({ label }: { label: string }) { return <View style={styles.pill}><Text style={styles.pillText}>{label}</Text></View>; }
function StatCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (<View style={[styles.statCard, { borderColor: color ?? C.border }]}>
    <Text style={[styles.statValue, { color: color ?? C.accent }]}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>);
}
function Btn({ title, onPress, color, small, testID }: { title: string; onPress: () => void; color?: string; small?: boolean; testID?: string }) {
  return (<TouchableOpacity testID={testID} style={[styles.btnPrimary, color ? { backgroundColor: color } : null, small ? { paddingVertical: 8 } : null]} onPress={onPress} activeOpacity={0.8}>
    <Text style={[styles.btnPrimaryText, small ? { fontSize: 12 } : null]}>{title}</Text>
  </TouchableOpacity>);
}
function ClearBtn({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return (<TouchableOpacity testID={testID} style={styles.btnSecondary} onPress={onPress} activeOpacity={0.8}>
    <Text style={styles.btnSecondaryText}>Clear</Text>
  </TouchableOpacity>);
}
function ExportBtn({ onPress, label = 'Export CSV', testID }: { onPress: () => void; label?: string; testID?: string }) {
  return (<TouchableOpacity testID={testID} style={styles.exportBtn} onPress={onPress} activeOpacity={0.8}>
    <Text style={styles.exportBtnText}>⬇ {label}</Text>
  </TouchableOpacity>);
}
function SeqInput({
  value,
  onChange,
  error,
  label,
  placeholder,
  seqType = 'DNA',
  testID,
  errorTestID,
}: {
  value: string;
  onChange: (v: string) => void;
  error: string;
  label?: string;
  placeholder?: string;
  seqType?: SequenceType;
  testID?: string;
  errorTestID?: string;
}) {
  const meta = SEQUENCE_TYPE_META[seqType];
  return (<>
    <Text style={styles.inputLabel}>{label ?? meta.inputLabel}</Text>
    <TextInput testID={testID} value={value} onChangeText={onChange} placeholder={placeholder ?? meta.placeholder}
      placeholderTextColor={C.muted} autoCapitalize="characters" multiline
      style={[styles.input, error ? styles.inputError : null]} />
    {error ? <Text testID={errorTestID} style={styles.errorText}>{error}</Text> : null}
  </>);
}
function SectionTitle({ t }: { t: string }) { return <Text style={styles.sectionTitle}>{t}</Text>; }

function PlatformWebView({
  html,
  style,
  loadingText,
  frameCommand,
  dockingCommand,
  onViewerMessage,
}: {
  html: string;
  style?: any;
  loadingText?: string;
  frameCommand?: number;
  dockingCommand?: { seq: number; payload: Record<string, any> } | null;
  onViewerMessage?: (data: any) => void;
}) {
  const iframeRef = useRef<any>(null);
  const webViewRef = useRef<any>(null);
  const onMsgRef = useRef(onViewerMessage);
  onMsgRef.current = onViewerMessage;

  useEffect(() => {
    if (typeof frameCommand !== 'number') return;
    if (Platform.OS === 'web') {
      try {
        const targetOrigin = typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
          ? window.location.origin
          : null;
        if (targetOrigin) {
          iframeRef.current?.contentWindow?.postMessage({ type: 'SET_FRAME', index: frameCommand }, targetOrigin);
        }
      } catch {
        // ignore cross-frame postMessage errors during initial mount
      }
    } else {
      webViewRef.current?.injectJavaScript(`window.showFrame && window.showFrame(${frameCommand}); true;`);
    }
  }, [frameCommand]);

  useEffect(() => {
    if (!dockingCommand) return;
    if (Platform.OS === 'web') {
      try {
        const targetOrigin = typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
          ? window.location.origin
          : null;
        if (targetOrigin) {
          iframeRef.current?.contentWindow?.postMessage(
            { type: 'DOCKING_CMD', ...dockingCommand.payload },
            targetOrigin
          );
        }
      } catch {
        // ignore during initial mount
      }
    } else {
      const serialized = JSON.stringify(dockingCommand.payload).replace(/<\/script/gi, '<\\/script');
      webViewRef.current?.injectJavaScript(
        `window.handleDockingCommand && window.handleDockingCommand(${serialized}); true;`
      );
    }
  }, [dockingCommand]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handler = (ev: MessageEvent) => {
      if (!onMsgRef.current) return;
      if (ev.origin !== window.location.origin) return;
      if (!iframeRef.current?.contentWindow || ev.source !== iframeRef.current.contentWindow) return;
      if (ev.data && typeof ev.data === 'object' && typeof ev.data.type === 'string') {
        onMsgRef.current(ev.data);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  if (Platform.OS === 'web') {
    return (
      <iframe
        ref={iframeRef}
        srcDoc={html}
        style={{ width: '100%', height: '100%', border: 'none', backgroundColor: '#020b12', display: 'block' }}
        sandbox="allow-scripts allow-same-origin"
        title="BioAnalyzer 3D Viewer"
      />
    );
  }
  return (
    <WebView
      ref={webViewRef}
      source={{ html }}
      style={style}
      scrollEnabled={false}
      originWhitelist={['*']}
      javaScriptEnabled={true}
      domStorageEnabled={true}
      onMessage={
        onViewerMessage
          ? (ev: any) => {
              try {
                const parsed = JSON.parse(ev.nativeEvent.data);
                onMsgRef.current?.(parsed);
              } catch {
                // ignore malformed messages
              }
            }
          : undefined
      }
      startInLoadingState={Boolean(loadingText)}
      renderLoading={loadingText ? () => (
        <View style={styles.webviewLoading}>
          <ActivityIndicator color={C.accent} size="large" />
          <Text style={{ color: C.accent, marginTop: 12, fontFamily: 'monospace' }}>
            {loadingText}
          </Text>
        </View>
      ) : undefined}
    />
  );
}

function DNAHelixAvatar({ size = 56, pulse = false }: { size?: number; pulse?: boolean }) {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!pulse) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(anim, { toValue: 1.12, duration: 800, useNativeDriver: Platform.OS !== 'web', easing: Easing.inOut(Easing.ease) }),
      Animated.timing(anim, { toValue: 1, duration: 800, useNativeDriver: Platform.OS !== 'web', easing: Easing.inOut(Easing.ease) }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const s = size;
  return (
    <Animated.View style={{ width: s, height: s, transform: [{ scale: anim }] }}>
      <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: C.accentDim, borderWidth: 2, borderColor: C.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <View style={{ width: s * 0.55, height: s * 0.55, borderRadius: 4, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.borderBright, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', gap: 4, marginBottom: 3 }}>
            <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: C.accent }} />
            <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: C.accent2 }} />
          </View>
          <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: C.accent, opacity: 0.8 }} />
        </View>
        {[0, 1, 2, 3].map(i => <View key={'l' + i} style={{ position: 'absolute', left: 3, top: s * 0.12 + i * (s * 0.18), width: 4, height: 4, borderRadius: 2, backgroundColor: i % 2 === 0 ? C.accent : C.accent2, opacity: 0.9 }} />)}
        {[0, 1, 2, 3].map(i => <View key={'r' + i} style={{ position: 'absolute', right: 3, top: s * 0.12 + i * (s * 0.18), width: 4, height: 4, borderRadius: 2, backgroundColor: i % 2 === 0 ? C.accent2 : C.accent, opacity: 0.9 }} />)}
      </View>
    </Animated.View>
  );
}

type Msg = { role: 'user' | 'assistant'; text: string; disclaimer?: string };

const HELIXBOT_WELCOME_MSG =
  "Hi! I'm HelixBot — your BioAnalyzer scientific assistant. Ask about your active tool results, sequences, mutations, docking scores, or bioinformatics concepts.";

function FormattedReplyText({ text, isUser }: { text: string; isUser?: boolean }) {
  if (isUser) {
    return <Text style={[styles.msgText, { color: C.onAccent }]}>{text}</Text>;
  }
  const segments = text.split(/(```[\s\S]*?```)/g).filter(Boolean);
  return (
    <View style={{ gap: 6, maxWidth: '100%', minWidth: 0 }}>
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const code = seg.replace(/^```[^\n]*\n?/, '').replace(/```$/, '').trim();
          return (
            <ScrollView
              key={idx}
              horizontal
              showsHorizontalScrollIndicator
              style={{ backgroundColor: C.surface2, borderWidth: 1, borderColor: C.border, borderRadius: 6, maxWidth: '100%' }}
              contentContainerStyle={{ padding: 8 }}
            >
              <Text selectable style={{ fontFamily: 'monospace', fontSize: 11, color: C.accent, lineHeight: 16 }}>
                {code}
              </Text>
            </ScrollView>
          );
        }
        const lines = seg.split('\n');
        return (
          <View key={idx} style={{ gap: 3, maxWidth: '100%', minWidth: 0 }}>
            {lines.map((rawLine, li) => {
              const line = rawLine.trimEnd();
              if (!line.trim()) return <View key={li} style={{ height: 3 }} />;
              const isHeading = /^#{1,3}\s+/.test(line);
              const isBullet = /^[-*]\s+/.test(line.trim());
              const display = isHeading
                ? line.replace(/^#{1,3}\s+/, '')
                : isBullet
                  ? '• ' + line.trim().slice(2)
                  : line;
              const parts = display.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
              return (
                <Text
                  key={li}
                  style={[
                    styles.msgText,
                    isHeading && { fontWeight: '700', color: C.white, marginTop: 2 },
                  ]}
                >
                  {parts.map((part, pi) => {
                    if (part.startsWith('**') && part.endsWith('**')) {
                      return (
                        <Text key={pi} style={{ fontWeight: '700', color: C.white }}>
                          {part.slice(2, -2)}
                        </Text>
                      );
                    }
                    if (part.startsWith('`') && part.endsWith('`')) {
                      return (
                        <Text key={pi} style={{ fontFamily: 'monospace', color: C.accent }}>
                          {part.slice(1, -1)}
                        </Text>
                      );
                    }
                    return <Text key={pi}>{part}</Text>;
                  })}
                </Text>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

function AIAssistant() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const isTablet = width >= 600 && width < 960;
  const { resolved, clearAllContext } = useBioAnalyzerContext();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: 'assistant', text: HELIXBOT_WELCOME_MSG },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeModel, setActiveModel] = useState('');
  const scrollRef = useRef<any>(null);
  const abortRef = useRef<AbortController | null>(null);

  const clearChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setErrorMsg('');
    setMsgs([{ role: 'assistant', text: HELIXBOT_WELCOME_MSG }]);
  };

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const history: HelixBotHistoryTurn[] = msgs
      .slice(1)
      .map((m) => ({ role: m.role, content: m.text }));

    setInput('');
    setErrorMsg('');
    setMsgs((prev) => [...prev, { role: 'user', text }]);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await sendHelixBotMessage({
        message: text,
        history,
        resolvedContext: resolved,
        signal: controller.signal,
      });
      setActiveModel(res.model);
      setMsgs((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, disclaimer: res.disclaimer },
      ]);
    } catch (err: unknown) {
      if (err instanceof HelixBotApiError && err.kind === 'cancelled') {
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'HelixBot could not process your request. Please retry.';
      setErrorMsg(msg);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };
  return (
    <>
      <View style={styles.fabWrap}>
        <TouchableOpacity testID="helixbot-open-button" style={styles.fab} onPress={() => setOpen(true)} activeOpacity={0.85}>
          <LucideIcon name="bot" size={16} color={C.onNavy} />
          <Text style={styles.fabLabel}>HelixBot</Text>
        </TouchableOpacity>
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <TouchableOpacity testID="helixbot-overlay" style={styles.modalOverlay} activeOpacity={1} onPress={() => setOpen(false)} />
          <View
            testID="helixbot-drawer"
            style={[
              styles.chatSheet,
              isDesktop ? styles.chatSheetDesktop : isTablet ? styles.chatSheetTablet : styles.chatSheetMobile,
            ]}
          >
            <View style={styles.chatHeader}>
              <DNAHelixAvatar size={40} />
              <View style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                <Text style={styles.chatTitle}>HelixBot</Text>
                <Text testID="helixbot-status-subtitle" style={styles.chatSubtitle} numberOfLines={1}>
                  {activeModel ? `SCIENTIFIC AI · ${activeModel}` : 'SCIENTIFIC AI · GROQ'}
                </Text>
              </View>
              <TouchableOpacity
                testID="helixbot-clear-button"
                onPress={clearChat}
                style={[styles.chatClose, { marginRight: 6, paddingHorizontal: 8, width: 'auto', flexShrink: 0 }]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: C.muted }}>Clear</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="helixbot-close-button" onPress={() => setOpen(false)} style={[styles.chatClose, { flexShrink: 0 }]}>
                <LucideIcon name="close" size={18} color={C.muted} />
              </TouchableOpacity>
            </View>
            <View testID="helixbot-context-banner" style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.surface2, borderBottomWidth: 1, borderBottomColor: C.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexShrink: 0 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: resolved.availability === 'current' ? C.accent : resolved.availability === 'preserved_from_previous_tool' ? C.gold : C.muted, fontSize: 10, fontWeight: '700' }}>
                  {resolved.headerIndicator}
                </Text>
                {resolved.secondaryIndicator && (
                  <Text style={{ color: C.muted, fontSize: 10, marginTop: 2 }}>
                    {resolved.secondaryIndicator}
                  </Text>
                )}
              </View>
              {(resolved.activeSnapshot || resolved.preservedSnapshot) && (
                <TouchableOpacity
                  testID="helixbot-clear-context-button"
                  onPress={clearAllContext}
                  style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}
                  activeOpacity={0.8}
                >
                  <Text style={{ fontSize: 10, fontWeight: '700', color: C.muted }}>Clear Context</Text>
                </TouchableOpacity>
              )}
            </View>
            <ScrollView testID="helixbot-messages" ref={scrollRef} style={styles.chatMsgs} contentContainerStyle={{ padding: 12, gap: 10 }}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
              {msgs.map((m, i) => (
                <View key={i} testID={`helixbot-message-${m.role}-${i}`} style={[styles.msgRow, m.role === 'user' && styles.msgRowUser]}>
                  <View style={[styles.msgBubble, m.role === 'user' ? styles.msgUser : styles.msgBot]}>
                    {m.role === 'assistant' && <View style={{ marginBottom: 6 }}><DNAHelixAvatar size={24} /></View>}
                    <FormattedReplyText text={m.text} isUser={m.role === 'user'} />
                    {m.disclaimer && (
                      <Text style={{ fontSize: 10, color: C.muted, marginTop: 6, fontStyle: 'italic' }}>
                        {m.disclaimer}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
              {loading && (
                <View testID="helixbot-loading" style={styles.msgRow}>
                  <View style={[styles.msgBubble, styles.msgBot, { flexDirection: 'row', alignItems: 'center' }]}>
                    <ActivityIndicator color={C.accent} size="small" />
                    <Text style={[styles.msgText, { marginLeft: 8, opacity: 0.7 }]}>Thinking…</Text>
                  </View>
                </View>
              )}
              {errorMsg ? (
                <View testID="helixbot-error" style={{ backgroundColor: '#ff6b6b18', borderWidth: 1, borderColor: C.warn, borderRadius: 8, padding: 10 }}>
                  <Text style={{ color: C.warn, fontSize: 12 }}>{errorMsg}</Text>
                </View>
              ) : null}
            </ScrollView>
            <View style={styles.chatInputRow}>
              <TextInput testID="helixbot-input" value={input} onChangeText={setInput} placeholder="Ask about your results…" placeholderTextColor={C.muted}
                style={styles.chatInput} multiline maxLength={1500} onSubmitEditing={send} returnKeyType="send" />
              <TouchableOpacity testID="helixbot-send-button" style={[styles.sendBtn, (!input.trim() || loading) ? { opacity: 0.4 } : null]}
                onPress={send} disabled={!input.trim() || loading} activeOpacity={0.8}>
                <LucideIcon name="send" size={16} color={C.onAccent} />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function GCBar({ gc }: { gc: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(anim, { toValue: gc / 100, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [gc]);
  const width = anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  return (<View style={styles.barTrack}><Animated.View style={[styles.barFill, { width }]} /><View style={[styles.barDivider, { left: '60%' }]} /></View>);
}
function BaseTag({ base, count, total }: { base: string; count: number; total: number }) {
  const pct = total ? ((count / total) * 100).toFixed(1) : '0.0';
  return (<View style={[styles.baseTag, { borderColor: BASE_COLOR[base] + '66' }]}>
    <View style={[styles.baseDot, { backgroundColor: BASE_COLOR[base] }]} /><Text style={[styles.baseLabel, { color: BASE_COLOR[base] }]}>{base}</Text>
    <Text style={styles.baseCount}>{count}</Text><Text style={styles.basePct}>{pct}%</Text>
  </View>);
}

// ─── TAB SCREENS ───

function ToolWithInsights({
  insight,
  testID,
  children,
}: {
  insight: ScientificInsightContent;
  testID?: string;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <View style={isDesktop ? styles.toolSplitDesktop : styles.toolSplitMobile}>
        <View style={styles.toolMainCol}>{children}</View>
        <ScientificInsightsPanel insight={insight} testID={testID} />
      </View>
    </ScrollView>
  );
}

function GCTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<'DNA' | 'RNA'>('DNA');
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<any>(null); const { anim, run } = useFade();
  const onSelectType = (next: SequenceType) => {
    const t = next === 'RNA' ? 'RNA' : 'DNA';
    setSeqType(t);
    setResult(null);
    setErr(getSequenceValidationError(seq, t));
  };
  const onChange = (v: string) => { setSeq(v); setErr(v && !validateSequenceByType(v, seqType) ? (seqType === 'DNA' ? 'Only A, T, G, C characters allowed' : SEQUENCE_TYPE_META[seqType].invalidError) : ''); };
  const calc = () => {
    const t = seq.trim();
    if (!t) { setErr(seqType === 'DNA' ? 'Enter a DNA sequence' : SEQUENCE_TYPE_META[seqType].emptyError); return; }
    if (!validateSequenceByType(t, seqType)) { setErr(SEQUENCE_TYPE_META[seqType].invalidError); return; }
    const s = cleanSequenceByType(t, seqType);
    if (!s.length) { setErr('No valid bases'); return; }
    const G = (s.match(/G/g) || []).length, Cb = (s.match(/C/g) || []).length, A = (s.match(/A/g) || []).length;
    const T = seqType === 'DNA' ? (s.match(/T/g) || []).length : 0;
    const U = seqType === 'RNA' ? (s.match(/U/g) || []).length : 0;
    const gc = ((G + Cb) / s.length) * 100;
    const nextRes = { G, C: Cb, A, T, U, len: s.length, gc, at: 100 - gc, seqType };
    setResult(nextRes);
    const tmC = s.length < 14
      ? (A + (seqType === 'RNA' ? U : T)) * 2 + (G + Cb) * 4
      : Number((64.9 + (41 * (G + Cb - 16.4)) / s.length).toFixed(1));
    publishToolContext('gc', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${seqType} · ${gc.toFixed(1)}% GC · ${s.length} ${seqType === 'RNA' ? 'nt' : 'bp'}`,
          seqType,
          length: s.length,
          gcPct: Number(gc.toFixed(2)),
          atOrAuPct: Number((100 - gc).toFixed(2)),
          tmC,
          A,
          T_or_U: seqType === 'RNA' ? U : T,
          G,
          C: Cb,
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResult(null); setErr(''); };
  const isRNA = (result?.seqType ?? seqType) === 'RNA';
  const gcLabel = result ? (result.gc < 40 ? (isRNA ? 'AU-rich' : 'AT-rich') : result.gc > 60 ? 'GC-rich' : 'Balanced') : '';
  const doExport = () => {
    if (!result) return;
    const secondLabel = result.seqType === 'RNA' ? 'AU%' : 'AT%';
    const secondBase = result.seqType === 'RNA' ? 'U count' : 'T count';
    const secondCount = result.seqType === 'RNA' ? result.U : result.T;
    exportCSV('gc_content.csv', ['Metric', 'Value'], [['Type', result.seqType], ['GC%', result.gc.toFixed(2)], [secondLabel, result.at.toFixed(2)], ['Length', result.len], ['A count', result.A], [secondBase, secondCount], ['G count', result.G], ['C count', result.C]]);
  };
  return (<ToolWithInsights testID="gc-insights-panel" insight={buildGCInsights(result)}>
    <Card><Pill label="GC CONTENT" /><Text style={styles.cardTitle}>GC Content Calculator</Text><Text style={styles.cardDesc}>Percentage of G & C bases in {seqType} ({SEQUENCE_TYPE_META[seqType].allowedChars}) — key indicator of duplex stability and Tm.</Text>
      <SequenceTypeSelector value={seqType} options={['DNA', 'RNA']} onChange={onSelectType} testIDPrefix="gc-seqtype" />
      <SequenceFileUpload
        testIDPrefix="gc-upload"
        allowedTypes={['DNA', 'RNA']}
        onApplyRecord={({ sequence, detectedType }) => {
          const t = detectedType === 'RNA' ? 'RNA' : 'DNA';
          setSeqType(t);
          setSeq(sequence);
          setResult(null);
          setErr(sequence && !validateSequenceByType(sequence, t) ? (t === 'DNA' ? 'Only A, T, G, C characters allowed' : SEQUENCE_TYPE_META[t].invalidError) : '');
        }}
        onClear={clear}
      />
      <SeqInput testID="gc-sequence-input" errorTestID="gc-error" seqType={seqType} value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="gc-analyze-button" title="Calculate" onPress={calc} /><ClearBtn testID="gc-clear-button" onPress={clear} /></View>
    </Card>
    {result && (<Animated.View style={{ opacity: anim }}><Card testID="gc-result">
      <View style={styles.resultHeader}><Text style={styles.resultTitle}>Results</Text>
        <View style={[styles.badge, result.gc < 40 || result.gc > 60 ? { backgroundColor: '#ff6b6b22', borderColor: C.warn } : { backgroundColor: C.accentDim, borderColor: C.accent }]}>
          <Text style={[styles.badgeText, { color: result.gc < 40 || result.gc > 60 ? C.warn : C.accent }]}>{gcLabel}</Text></View></View>
      <View style={styles.statsRow}><StatCard label="GC%" value={result.gc.toFixed(2) + '%'} color={C.accent} /><StatCard label={result.seqType === 'RNA' ? 'AU%' : 'AT%'} value={result.at.toFixed(2) + '%'} color={C.atBar} /><StatCard label="Length" value={String(result.len)} color={C.purple} /></View>
      <Text style={styles.barLabel}>GC ← Distribution → {result.seqType === 'RNA' ? 'AU' : 'AT'}</Text><GCBar gc={result.gc} />
      <View style={styles.barLegend}><Text style={[styles.barLegendText, { color: C.accent }]}>{result.gc.toFixed(1)}%</Text><Text style={styles.barCutoff}>60% threshold</Text><Text style={[styles.barLegendText, { color: C.atBar }]}>{result.at.toFixed(1)}%</Text></View>
      <SectionTitle t="Base Composition" /><View style={styles.baseRow}>{(['A', result.seqType === 'RNA' ? 'U' : 'T', 'G', 'C'] as const).map(b => <BaseTag key={b} base={b} count={result[b]} total={result.len} />)}</View>
      <View style={styles.tmCard}><Text style={styles.tmLabel}>Estimated Melting Temp (Tm)</Text>
        <Text style={styles.tmValue}>{result.len < 14 ? `${(result.A + (result.seqType === 'RNA' ? result.U : result.T)) * 2 + (result.G + result.C) * 4} °C` : `${(64.9 + 41 * (result.G + result.C - 16.4) / result.len).toFixed(1)} °C`}</Text>
        <Text style={styles.tmNote}>{result.len < 14 ? (result.seqType === 'RNA' ? 'Wallace rule (<14 nt, approx.)' : 'Wallace rule (<14 bp, approx.)') : (result.seqType === 'RNA' ? 'Basic Tm formula (≥14 nt, ~50 mM Na⁺, approx.)' : 'Basic Tm formula (≥14 bp, ~50 mM Na⁺, approx.)')}</Text></View>
      <ExportBtn testID="gc-export-button" onPress={doExport} />
    </Card></Animated.View>)}
  </ToolWithInsights>);
}

function RCTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<'DNA' | 'RNA'>('DNA');
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<{ orig: string; rev: string; comp: string; rc: string; seqType: 'DNA' | 'RNA' } | null>(null); const { anim, run } = useFade();
  const onSelectType = (next: SequenceType) => {
    const t = next === 'RNA' ? 'RNA' : 'DNA';
    setSeqType(t);
    setResult(null);
    setErr(getSequenceValidationError(seq, t));
  };
  const onChange = (v: string) => { setSeq(v); setErr(v && !validateSequenceByType(v, seqType) ? (seqType === 'DNA' ? 'Only A, T, G, C characters allowed' : SEQUENCE_TYPE_META[seqType].invalidError) : ''); };
  const calc = () => {
    const t = seq.trim();
    if (!t) { setErr(seqType === 'DNA' ? 'Enter a sequence' : SEQUENCE_TYPE_META[seqType].emptyError); return; }
    if (!validateSequenceByType(t, seqType)) { setErr(SEQUENCE_TYPE_META[seqType].invalidError); return; }
    const s = cleanSequenceByType(t, seqType);
    const compMap = seqType === 'RNA' ? RNA_COMP : COMP;
    const comp = s.split('').map(b => compMap[b]).join('');
    const rc = comp.split('').reverse().join('');
    setResult({ orig: s, rev: s.split('').reverse().join(''), comp, rc, seqType });
    publishToolContext('rc', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${seqType} · ${s.length} ${seqType === 'RNA' ? 'nt' : 'bp'}${s === rc ? ' · Palindromic' : ''}`,
          seqType,
          length: s.length,
          isPalindrome: s === rc,
          origPreview: s.slice(0, 120),
          compPreview: comp.slice(0, 120),
          rcPreview: rc.slice(0, 120),
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResult(null); setErr(''); };
  const doExport = () => { if (!result) return; exportText('reverse_complement.txt', `Type: ${result.seqType}\nOriginal:\n${result.orig}\n\nComplement:\n${result.comp}\n\nReverse:\n${result.rev}\n\nReverse Complement:\n${result.rc}`); };
  function MB({ label, value, color }: { label: string; value: string; color: string }) { return (<View style={styles.monoBox}><Text style={[styles.monoLabel, { color }]}>{label}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}><Text style={[styles.monoSeq, { color }]}>{value}</Text></ScrollView></View>); }
  return (<ToolWithInsights testID="rc-insights-panel" insight={buildRCInsights(result)}><Card><Pill label="REVERSE COMPLEMENT" /><Text style={styles.cardTitle}>Reverse Complement</Text><Text style={styles.cardDesc}>Computes the reverse, complement ({seqType === 'RNA' ? 'A↔U, G↔C' : 'A↔T, G↔C'}), and reverse complement for {seqType} ({SEQUENCE_TYPE_META[seqType].allowedChars}).</Text>
    <SequenceTypeSelector value={seqType} options={['DNA', 'RNA']} onChange={onSelectType} testIDPrefix="rc-seqtype" />
    <SequenceFileUpload
      testIDPrefix="rc-upload"
      allowedTypes={['DNA', 'RNA']}
      onApplyRecord={({ sequence, detectedType }) => {
        const t = detectedType === 'RNA' ? 'RNA' : 'DNA';
        setSeqType(t);
        setSeq(sequence);
        setResult(null);
        setErr(sequence && !validateSequenceByType(sequence, t) ? (t === 'DNA' ? 'Only A, T, G, C characters allowed' : SEQUENCE_TYPE_META[t].invalidError) : '');
      }}
      onClear={clear}
    />
    <SeqInput testID="rc-sequence-input" errorTestID="rc-error" seqType={seqType} value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="rc-compute-button" title="Compute" onPress={calc} /><ClearBtn testID="rc-clear-button" onPress={clear} /></View></Card>
    {result && (<Animated.View style={{ opacity: anim }}><Card testID="rc-result"><Text style={styles.resultTitle}>Results ({result.seqType})</Text><View style={{ marginTop: 12, gap: 10 }}><MB label="5'→3' Original" value={result.orig} color={C.accent} /><MB label="Complement (3'→5')" value={result.comp} color={C.gold} /><MB label="Reverse (3'→5')" value={result.rev} color={C.purple} /><MB label="Reverse Complement" value={result.rc} color={C.green} /></View><View style={{ marginTop: 12 }}><ExportBtn testID="rc-export-button" onPress={doExport} label="Export TXT" /></View></Card></Animated.View>)}
  </ToolWithInsights>);
}

function TranslateTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<'DNA' | 'RNA'>('DNA');
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<{ codons: { codon: string; aa: string }[]; aaCount: number; remainder: number; seqType: 'DNA' | 'RNA' } | null>(null); const { anim, run } = useFade();
  const onSelectType = (next: SequenceType) => {
    const t = next === 'RNA' ? 'RNA' : 'DNA';
    setSeqType(t);
    setResult(null);
    setErr(getSequenceValidationError(seq, t));
  };
  const onChange = (v: string) => { setSeq(v); setErr(v && !validateSequenceByType(v, seqType) ? (seqType === 'DNA' ? 'Only A, T, G, C characters allowed' : SEQUENCE_TYPE_META[seqType].invalidError) : ''); };
  const calc = () => {
    const t = seq.trim();
    if (!t) { setErr(seqType === 'DNA' ? 'Enter a sequence' : SEQUENCE_TYPE_META[seqType].emptyError); return; }
    if (!validateSequenceByType(t, seqType)) { setErr(SEQUENCE_TYPE_META[seqType].invalidError); return; }
    const s = cleanSequenceByType(t, seqType);
    if (s.length < 3) { setErr('Need at least 3 bases'); return; }
    const codons: { codon: string; aa: string }[] = []; let stopped = false;
    for (let i = 0; i + 2 < s.length; i += 3) {
      const codon = s.slice(i, i + 3);
      const lookup = seqType === 'RNA' ? rnaCodonToDna(codon) : codon;
      const aa = CODON_TABLE[lookup] ?? '???';
      codons.push({ codon, aa });
      if (aa === 'Stop') { stopped = true; break; }
    }
    const aaCount = codons.filter(c => c.aa !== 'Stop').length;
    const remainder = stopped ? 0 : s.length % 3;
    setResult({ codons, aaCount, remainder, seqType });
    publishToolContext('trans', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${seqType} · ${aaCount} aa${stopped ? ' (Stop)' : ''}`,
          seqType,
          aaCount,
          codonCount: codons.length,
          hasStopCodon: stopped,
          remainderBases: remainder,
          proteinPreview: codons.filter(c => c.aa !== 'Stop').slice(0, 24).map(c => c.aa).join('-'),
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResult(null); setErr(''); };
  const doExport = () => { if (!result) return; exportCSV('translation.csv', ['Position', 'Codon', 'Amino Acid'], result.codons.map((c, i) => [i + 1, c.codon, c.aa])); };
  return (<ToolWithInsights testID="translate-insights-panel" insight={buildTranslationInsights(result)}><Card><Pill label="PROTEIN TRANSLATION" /><Text style={styles.cardTitle}>{seqType} → Protein</Text><Text style={styles.cardDesc}>Translates coding {seqType} ({SEQUENCE_TYPE_META[seqType].allowedChars}, frame +1) into amino acids using the standard genetic code.</Text>
    <SequenceTypeSelector value={seqType} options={['DNA', 'RNA']} onChange={onSelectType} testIDPrefix="translate-seqtype" />
    <SequenceFileUpload
      testIDPrefix="translate-upload"
      allowedTypes={['DNA', 'RNA']}
      onApplyRecord={({ sequence, detectedType }) => {
        const t = detectedType === 'RNA' ? 'RNA' : 'DNA';
        setSeqType(t);
        setSeq(sequence);
        setResult(null);
        setErr(sequence && !validateSequenceByType(sequence, t) ? (t === 'DNA' ? 'Only A, T, G, C characters allowed' : SEQUENCE_TYPE_META[t].invalidError) : '');
      }}
      onClear={clear}
    />
    <SeqInput testID="translate-sequence-input" errorTestID="translate-error" seqType={seqType} value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="translate-run-button" title="Translate" onPress={calc} /><ClearBtn testID="translate-clear-button" onPress={clear} /></View></Card>
    {result && (<Animated.View style={{ opacity: anim }}><Card testID="translate-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Codon Map ({result.seqType})</Text><View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}><Text style={[styles.badgeText, { color: C.accent }]}>{result.aaCount} aa</Text></View></View><View style={styles.codonGrid}>{result.codons.map((c, i) => (<View key={i} style={[styles.codonCell, { borderColor: (AA_COLOR[c.aa] ?? '#fff') + '55', backgroundColor: (AA_COLOR[c.aa] ?? '#fff') + '18' }]}><Text style={styles.codonText}>{c.codon}</Text><Text style={[styles.codonAA, { color: AA_COLOR[c.aa] ?? '#fff' }]}>{c.aa}</Text></View>))}</View>{result.remainder > 0 && <Text style={[styles.tmNote, { marginTop: 10 }]}>Frame +1 · {result.remainder} trailing base{result.remainder > 1 ? 's' : ''} ignored (incomplete codon)</Text>}<View style={{ marginTop: 12 }}><ExportBtn testID="translate-export-button" onPress={doExport} /></View></Card></Animated.View>)}
  </ToolWithInsights>);
}

function alignSeqs(s1: string, s2: string) {
  const GAP = -2, MATCH = 1, MISMATCH = -1, m = s1.length, n = s2.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === 0 ? j * GAP : j === 0 ? i * GAP : 0));
  for (let i = 1; i <= m; i++)for (let j = 1; j <= n; j++)dp[i][j] = Math.max(dp[i - 1][j - 1] + (s1[i - 1] === s2[j - 1] ? MATCH : MISMATCH), dp[i - 1][j] + GAP, dp[i][j - 1] + GAP);
  let a1 = '', a2 = '', mid = '', i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + (s1[i - 1] === s2[j - 1] ? MATCH : MISMATCH)) { a1 = s1[i - 1] + a1; a2 = s2[j - 1] + a2; mid = (s1[i - 1] === s2[j - 1] ? '|' : '.') + mid; i--; j--; }
    else if (i > 0 && dp[i][j] === dp[i - 1][j] + GAP) { a1 = s1[i - 1] + a1; a2 = '-' + a2; mid = ' ' + mid; i--; }
    else { a1 = '-' + a1; a2 = s2[j - 1] + a2; mid = ' ' + mid; j--; }
  }
  const matches = mid.split('').filter(c => c === '|').length;
  return { a1, a2, mid, score: dp[m][n], identity: ((matches / Math.max(a1.length, 1)) * 100).toFixed(1), matches };
}

function AlignTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<SequenceType>('DNA');
  const [s1, setS1] = useState(''); const [s2, setS2] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<ReturnType<typeof alignSeqs> | null>(null); const { anim, run } = useFade();
  const onSelectType = (next: SequenceType) => {
    setSeqType(next);
    setResult(null);
    setErr(getSequenceValidationError(s1, next) || getSequenceValidationError(s2, next));
  };
  const calc = () => {
    const t1 = s1.trim(), t2 = s2.trim();
    if (!t1 || !t2) { setErr('Enter both sequences'); return; }
    if (!validateSequenceByType(t1, seqType) || !validateSequenceByType(t2, seqType)) {
      setErr(SEQUENCE_TYPE_META[seqType].invalidError);
      return;
    }
    const c1 = cleanSequenceByType(t1, seqType), c2 = cleanSequenceByType(t2, seqType);
    if (c1.length > 200 || c2.length > 200) { setErr(seqType === 'DNA' ? 'Max 200 bp each' : `Max 200 ${SEQUENCE_TYPE_META[seqType].unit} each`); return; }
    setErr('');
    const aln = alignSeqs(c1, c2);
    setResult(aln);
    const gaps = (aln.a1.match(/-/g) || []).length + (aln.a2.match(/-/g) || []).length;
    publishToolContext('align', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${seqType} · ${aln.identity}% identity (score ${aln.score})`,
          seqType,
          seq1Length: c1.length,
          seq2Length: c2.length,
          alignedLength: aln.a1.length,
          identityPct: Number(aln.identity),
          matches: aln.matches,
          gaps,
          score: aln.score,
          a1Preview: aln.a1.slice(0, 120),
          a2Preview: aln.a2.slice(0, 120),
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setS1(''); setS2(''); setResult(null); setErr(''); };
  const doExport = () => { if (!result) return; exportText('alignment.txt', `Global Alignment (Needleman-Wunsch · ${seqType})\nIdentity: ${result.identity}%  Matches: ${result.matches}  Score: ${result.score}\n\nSeq1  ${result.a1}\n      ${result.mid}\nSeq2  ${result.a2}`); };
  return (<ToolWithInsights testID="align-insights-panel" insight={buildAlignInsights(result)}><Card><Pill label="SEQUENCE ALIGNMENT" /><Text style={styles.cardTitle}>Global Alignment</Text><Text style={styles.cardDesc}>Needleman–Wunsch ({seqType}: {SEQUENCE_TYPE_META[seqType].allowedChars}). Match +1 · Mismatch −1 · Gap −2. Max 200 {SEQUENCE_TYPE_META[seqType].unit}.</Text>
    <SequenceTypeSelector value={seqType} options={['DNA', 'RNA', 'Protein']} onChange={onSelectType} testIDPrefix="align-seqtype" />
    <SequenceFileUpload
      testIDPrefix="align-seq1-upload"
      label="Upload Sequence 1 File"
      allowedTypes={['DNA', 'RNA', 'Protein']}
      onApplyRecord={({ sequence, detectedType }) => {
        setSeqType(detectedType);
        setS1(sequence);
        setResult(null);
        setErr(getSequenceValidationError(sequence, detectedType) || getSequenceValidationError(s2, detectedType));
      }}
      onClear={() => { setS1(''); setResult(null); setErr(''); }}
    />
    <SeqInput testID="align-seq1-input" seqType={seqType} value={s1} onChange={v => { setS1(v); setErr(''); }} error={''} label={`${seqType} Sequence 1`} /><View style={{ height: 10 }} />
    <SequenceFileUpload
      testIDPrefix="align-seq2-upload"
      label="Upload Sequence 2 File"
      allowedTypes={['DNA', 'RNA', 'Protein']}
      onApplyRecord={({ sequence, detectedType }) => {
        setSeqType(detectedType);
        setS2(sequence);
        setResult(null);
        setErr(getSequenceValidationError(s1, detectedType) || getSequenceValidationError(sequence, detectedType));
      }}
      onClear={() => { setS2(''); setResult(null); setErr(''); }}
    />
    <SeqInput testID="align-seq2-input" seqType={seqType} value={s2} onChange={v => { setS2(v); setErr(''); }} error={''} label={`${seqType} Sequence 2`} />{err ? <Text testID="align-error" style={styles.errorText}>{err}</Text> : null}<View style={styles.btnRow}><Btn testID="align-run-button" title="Align" onPress={calc} /><ClearBtn testID="align-clear-button" onPress={clear} /></View></Card>
    {result && (<Animated.View style={{ opacity: anim }}><Card testID="align-result"><Text style={styles.resultTitle}>Alignment Results</Text><View style={styles.statsRow}><StatCard label="Identity" value={result.identity + '%'} color={C.accent} /><StatCard label="Matches" value={String(result.matches)} color={C.green} /><StatCard label="Score" value={String(result.score)} color={C.purple} /></View><View style={styles.alignBox}><ScrollView horizontal showsHorizontalScrollIndicator><View><Text style={[styles.alignSeq, { color: C.accent }]}>Seq1  {result.a1}</Text><Text style={styles.alignMid}>      {result.mid}</Text><Text style={[styles.alignSeq, { color: C.gold }]}>Seq2  {result.a2}</Text></View></ScrollView></View><View style={styles.legendRow}><Text style={styles.legendItem}><Text style={{ color: C.green }}>|</Text> match</Text><Text style={styles.legendItem}><Text style={{ color: C.warn }}>.</Text> mismatch</Text><Text style={styles.legendItem}><Text style={{ color: C.muted }}>─</Text> gap</Text></View><View style={{ marginTop: 12 }}><ExportBtn testID="align-export-button" onPress={doExport} label="Export TXT" /></View></Card></Animated.View>)}
  </ToolWithInsights>);
}

function RETab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType] = useState<SequenceType>('DNA');
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [results, setResults] = useState<{ name: string; site: string; cut: string; positions: number[]; cutPositions: number[] }[] | null>(null); const { anim, run } = useFade();
  const onChange = (v: string) => { setSeq(v); setErr(v && !validate(v) ? 'Only A, T, G, C' : ''); };
  const calc = () => {
    const t = seq.trim(); if (!t) { setErr('Enter a sequence'); return; } if (!validate(t)) return; const s = cleanSeq(t);
    const found = ENZYMES.map(e => { const positions: number[] = []; const cutPositions: number[] = []; const cutOffset = e.cut.indexOf('↓'); let idx = s.indexOf(e.site); while (idx !== -1) { positions.push(idx + 1); cutPositions.push(idx + cutOffset); idx = s.indexOf(e.site, idx + 1); } return { ...e, positions, cutPositions }; }).filter(e => e.positions.length > 0);
    setResults(found);
    const totalCuts = found.reduce((sum, r) => sum + r.cutPositions.length, 0);
    const allCuts = Array.from(new Set(found.flatMap(r => r.cutPositions))).sort((a, b) => a - b);
    const fragments: number[] = [];
    if (s.length > 0 && allCuts.length > 0) {
      let prev = 0;
      for (const c of allCuts) {
        if (c > prev && c <= s.length) { fragments.push(c - prev); prev = c; }
      }
      if (prev < s.length) fragments.push(s.length - prev);
    }
    publishToolContext('re', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${found.length} enzyme${found.length === 1 ? '' : 's'} · ${totalCuts} cut${totalCuts === 1 ? '' : 's'}`,
          seqLength: s.length,
          hitEnzymeCount: found.length,
          totalCuts,
          enzymes: found.slice(0, 8).map(r => `${r.name} (${r.site}) @ ${r.positions.slice(0, 3).join(',')}`),
          linearFragmentsBp: fragments.length > 0 ? fragments.slice(0, 10).map(String) : ['none'],
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResults(null); setErr(''); };
  const doExport = () => { if (!results) return; exportCSV('restriction_sites.csv', ['Enzyme', 'Recognition Site', 'Cut Notation', 'Site Positions (1-based)', 'Cut Positions (5\' after base)', 'Count'], results.map(r => [r.name, r.site, r.cut, r.positions.join(';'), r.cutPositions.join(';'), r.positions.length])); };
  return (<ToolWithInsights testID="re-insights-panel" insight={buildRestrictionInsights(results, cleanSeq(seq).length)}><Card><Pill label="RESTRICTION ENZYMES" /><Text style={styles.cardTitle}>Cut Site Finder</Text><Text style={styles.cardDesc}>Scans double-stranded DNA (A, T, G, C) for 15 common restriction enzyme recognition sites and 5' top-strand cleavage positions.</Text>
    <SequenceTypeSelector value={seqType} options={['DNA']} onChange={() => {}} testIDPrefix="re-seqtype" note="DNA only (dsDNA cleavage)" />
    <SequenceFileUpload
      testIDPrefix="re-upload"
      allowedTypes={['DNA']}
      onApplyRecord={({ sequence }) => {
        setSeq(sequence);
        setResults(null);
        setErr(sequence && !validate(sequence) ? 'Only A, T, G, C' : '');
      }}
      onClear={clear}
    />
    <SeqInput testID="re-sequence-input" errorTestID="re-error" seqType={seqType} value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="re-find-button" title="Find Sites" onPress={calc} /><ClearBtn testID="re-clear-button" onPress={clear} /></View></Card>
    {results !== null && (<Animated.View style={{ opacity: anim }}><Card testID="re-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Cut Sites</Text><View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}><Text style={[styles.badgeText, { color: C.accent }]}>{results.length} hit{results.length !== 1 ? 's' : ''}</Text></View></View>
      {results.length === 0 ? <Text style={styles.cardDesc}>No recognition sites found.</Text> : results.map((r, i) => (<View key={i} style={[styles.enzymeRow, i === results.length - 1 && { borderBottomWidth: 0 }]}><View><Text style={styles.enzymeName}>{r.name}</Text><Text style={styles.enzymeSite}>{r.cut}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.enzymeCount}>{r.positions.length}×</Text><Text style={styles.enzymePos}>site: {r.positions.slice(0, 4).join(', ')}{r.positions.length > 4 ? '…' : ''} · cut: {r.cutPositions.slice(0, 4).join(', ')}{r.cutPositions.length > 4 ? '…' : ''}</Text></View></View>))}
      {results.length > 0 && <View style={{ marginTop: 12 }}><ExportBtn testID="re-export-button" onPress={doExport} /></View>}
    </Card></Animated.View>)}
  </ToolWithInsights>);
}

interface ORFResult {
  strand: '+' | '-';
  frame: '+1' | '+2' | '+3' | '-1' | '-2' | '-3';
  start: number;
  end: number;
  len: number;
  aaLen: number;
  protein: string;
  codingSeq: string;
}

const AA_3_TO_1: Record<string, string> = {
  Phe: 'F', Leu: 'L', Ile: 'I', Met: 'M', Val: 'V', Ser: 'S', Pro: 'P', Thr: 'T',
  Ala: 'A', Tyr: 'Y', His: 'H', Gln: 'Q', Asn: 'N', Lys: 'K', Asp: 'D', Glu: 'E',
  Cys: 'C', Trp: 'W', Arg: 'R', Gly: 'G',
};

function findSixFrameORFs(seq: string): { orfs: ORFResult[] } | { error: string } {
  const t = seq.trim();
  if (!t) return { error: 'Enter a sequence' };
  if (!validate(t)) return { error: 'Only A, T, G, C' };
  const s = cleanSeq(t);
  if (s.length < 6) return { error: 'Sequence too short (need at least 6 bp)' };

  const L = s.length;
  const rc = s.split('').map(b => COMP[b]).join('').split('').reverse().join('');
  const found: ORFResult[] = [];
  const seen = new Set<string>();

  const scanStrand = (strandSeq: string, strand: '+' | '-') => {
    for (let f = 0; f < 3; f++) {
      const frame = `${strand}${f + 1}` as ORFResult['frame'];
      let activeStarts: number[] = [];
      for (let i = f; i + 2 < L; i += 3) {
        const codon = strandSeq.slice(i, i + 3);
        const aa3 = CODON_TABLE[codon];
        if (codon === 'ATG') {
          activeStarts.push(i);
        } else if (aa3 === 'Stop' && activeStarts.length > 0) {
          for (const startIdx of activeStarts) {
            const codingSeq = strandSeq.slice(startIdx, i + 3);
            const len = codingSeq.length;
            const start = strand === '+' ? startIdx + 1 : L - (i + 2);
            const end = strand === '+' ? i + 3 : L - startIdx;
            const key = `${strand}:${frame}:${start}:${end}`;
            if (seen.has(key)) continue;
            seen.add(key);
            let protein = '';
            for (let p = 0; p + 2 < len - 3; p += 3) {
              const res3 = CODON_TABLE[codingSeq.slice(p, p + 3)];
              protein += AA_3_TO_1[res3] ?? 'X';
            }
            found.push({
              strand,
              frame,
              start,
              end,
              len,
              aaLen: protein.length,
              protein,
              codingSeq,
            });
          }
          activeStarts = [];
        }
      }
    }
  };

  scanStrand(s, '+');
  scanStrand(rc, '-');

  found.sort((a, b) =>
    b.len - a.len || a.start - b.start || (a.strand === b.strand ? a.frame.localeCompare(b.frame) : a.strand === '+' ? -1 : 1)
  );
  return { orfs: found };
}

function ORFTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [orfs, setOrfs] = useState<ORFResult[] | null>(null); const { anim, run } = useFade();
  const onChange = (v: string) => { setSeq(v); setErr(v && !validate(v) ? 'Only A, T, G, C' : ''); };
  const findORFs = () => {
    const res = findSixFrameORFs(seq);
    if ('error' in res) { setErr(res.error); return; }
    setErr('');
    setOrfs(res.orfs);
    const longest = res.orfs.length > 0 ? [...res.orfs].sort((a, b) => b.len - a.len)[0] : null;
    publishToolContext('orf', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${res.orfs.length} ORF${res.orfs.length === 1 ? '' : 's'}${longest ? ` · longest ${longest.len} bp (${longest.frame})` : ''}`,
          orfCount: res.orfs.length,
          longestBp: longest?.len ?? null,
          longestAa: longest?.aaLen ?? null,
          longestFrame: longest?.frame ?? null,
          topOrfs: [...res.orfs].sort((a, b) => b.len - a.len).slice(0, 4).map(o => `${o.frame} ${o.start}-${o.end} (${o.len}bp/${o.aaLen}aa)`),
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setOrfs(null); setErr(''); };
  const doExport = () => {
    if (!orfs) return;
    exportCSV(
      'orfs.csv',
      ['Strand', 'Frame', 'Start', 'End', 'Length (bp)', 'Length (aa)', 'Protein', 'Coding Sequence (5\'-3\')'],
      orfs.map(o => [o.strand, o.frame, o.start, o.end, o.len, o.aaLen, o.protein, o.codingSeq])
    );
  };
  const frameColor = (f: ORFResult['frame']) =>
    f === '+1' ? C.accent : f === '+2' ? C.purple : f === '+3' ? C.gold : f === '-1' ? C.accent2 : f === '-2' ? C.warn : C.green;
  return (<ToolWithInsights testID="orf-insights-panel" insight={buildORFInsights(orfs)}><Card><Pill label="ORF FINDER · 6-FRAME" /><Text style={styles.cardTitle}>Open Reading Frame Finder</Text><Text style={styles.cardDesc}>Finds complete canonical ATG→Stop ORFs across all 6 reading frames (+1..+3, −1..−3) on DNA (A, T, G, C) using the standard genetic code, including nested starts. Incomplete ORFs without a stop codon are not included.</Text>
    <SequenceTypeSelector value="DNA" options={['DNA']} onChange={() => {}} testIDPrefix="orf-seqtype" note="DNA only (6-frame dsDNA)" />
    <SequenceFileUpload
      testIDPrefix="orf-upload"
      allowedTypes={['DNA']}
      onApplyRecord={({ sequence }) => {
        setSeq(sequence);
        setOrfs(null);
        setErr(getSequenceValidationError(sequence, 'DNA'));
      }}
      onClear={clear}
    />
    <SeqInput testID="orf-sequence-input" errorTestID="orf-error" seqType="DNA" value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="orf-find-button" title="Find ORFs" onPress={findORFs} /><ClearBtn testID="orf-clear-button" onPress={clear} /></View></Card>
    {orfs !== null && (<Animated.View style={{ opacity: anim }}><Card testID="orf-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>ORFs Found</Text><View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}><Text style={[styles.badgeText, { color: C.accent }]}>{orfs.length} ORF{orfs.length !== 1 ? 's' : ''}</Text></View></View>
      {orfs.length === 0 ? <Text style={styles.cardDesc}>No complete ATG→Stop ORFs found across the 6 reading frames.</Text> : orfs.map((o, i) => {
        const col = frameColor(o.frame);
        return (<View key={`${o.frame}-${o.start}-${o.end}`} style={[styles.orfRow, i === orfs.length - 1 && { borderBottomWidth: 0 }]}>
          <View style={[styles.orfLeft, { flex: 1, paddingRight: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[styles.frameTag, { backgroundColor: col + '22', borderColor: col }]}><Text style={[styles.frameTagText, { color: col }]}>Frame {o.frame} ({o.strand})</Text></View>
              <Text style={styles.orfPos}>pos {o.start}–{o.end}</Text>
            </View>
            <Text style={[styles.orfPos, { fontFamily: 'monospace', color: C.accent }]} numberOfLines={1}>Protein: {o.protein}</Text>
            <Text style={[styles.orfPos, { fontFamily: 'monospace' }]} numberOfLines={1}>5'→3': {o.codingSeq}</Text>
          </View>
          <View style={styles.orfRight}><Text style={styles.orfLen}>{o.len} bp</Text><Text style={styles.orfAA}>{o.aaLen} aa</Text></View>
        </View>);
      })}
      {orfs.length > 0 && <View style={{ marginTop: 12 }}><ExportBtn testID="orf-export-button" onPress={doExport} /></View>}
    </Card></Animated.View>)}
  </ToolWithInsights>);
}

interface PrimerCandidate {
  strand: 'forward' | 'reverse';
  seq: string;
  start: number;
  end: number;
  length: number;
  gc: number;
  tm: number;
  maxHomopolymer: number;
  hasHomopolymer: boolean;
  gcClamp: 'Good' | 'Weak' | 'Excessive';
  selfComplementary: boolean;
  potentialHairpin: boolean;
  score: number;
  penalties: string[];
}

interface PrimerPair {
  fwd: PrimerCandidate;
  rev: PrimerCandidate;
  ampliconLen: number;
  deltaTm: number;
  potentialHeterodimer: boolean;
  pairScore: number;
  warnings: string[];
}

const PRIMER_THRESHOLDS = {
  minLen: 18,
  maxLen: 25,
  idealLen: 20,
  minTemplateLen: 40,
  prefMinGC: 40,
  prefMaxGC: 60,
  hardMinGC: 30,
  hardMaxGC: 70,
  prefMinTm: 55,
  prefMaxTm: 65,
  hardMinTm: 45,
  hardMaxTm: 72,
  prefMaxDeltaTm: 2.0,
  hardMaxDeltaTm: 5.0,
  homopolymerRun: 4,
};

function revCompDNA(s: string): string {
  return s.split('').map(b => COMP[b]).join('').split('').reverse().join('');
}

function calcPrimerTm(p: string): number {
  if (p.length < 14) {
    const A = (p.match(/A/g) || []).length, T = (p.match(/T/g) || []).length,
      G = (p.match(/G/g) || []).length, Cb = (p.match(/C/g) || []).length;
    return (A + T) * 2 + (G + Cb) * 4;
  }
  const G = (p.match(/G/g) || []).length, Cb = (p.match(/C/g) || []).length;
  return 64.9 + (41 * (G + Cb - 16.4)) / p.length;
}

function getMaxHomopolymer(s: string): number {
  let maxRun = 0, cur = 0, prev = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === prev) cur++;
    else { prev = s[i]; cur = 1; }
    if (cur > maxRun) maxRun = cur;
  }
  return maxRun;
}

function getGCClampStatus(s: string): 'Good' | 'Weak' | 'Excessive' {
  const tail = s.slice(-5);
  const gc3 = (tail.match(/[GC]/g) || []).length;
  const endsGC = s.endsWith('G') || s.endsWith('C');
  if (gc3 >= 4) return 'Excessive';
  if (endsGC && gc3 >= 1 && gc3 <= 3) return 'Good';
  return 'Weak';
}

function hasSelfDimer(s: string, minLen = 6): boolean {
  const rc = revCompDNA(s);
  for (let i = 0; i <= s.length - minLen; i++) {
    if (rc.includes(s.slice(i, i + minLen))) return true;
  }
  return false;
}

function hasPotentialHairpin(s: string, stemLen = 4, minLoop = 3): boolean {
  for (let i = 0; i <= s.length - (2 * stemLen + minLoop); i++) {
    const stemRC = revCompDNA(s.slice(i, i + stemLen));
    if (s.indexOf(stemRC, i + stemLen + minLoop) !== -1) return true;
  }
  return false;
}

function hasHeteroDimer(a: string, b: string, minLen = 6): boolean {
  const rcB = revCompDNA(b);
  for (let i = 0; i <= a.length - minLen; i++) {
    if (rcB.includes(a.slice(i, i + minLen))) return true;
  }
  // Check 3'-end 4bp complementarity (high extension risk)
  const end4A = a.slice(-4);
  const end4B = b.slice(-4);
  if (end4A.length === 4 && rcB.includes(end4A)) return true;
  if (end4B.length === 4 && revCompDNA(a).includes(end4B)) return true;
  return false;
}

function evaluatePrimerCandidate(
  seq: string,
  strand: 'forward' | 'reverse',
  start: number,
  end: number
): { candidate?: PrimerCandidate; rejectReason?: string } {
  const length = seq.length;
  const G = (seq.match(/G/g) || []).length, Cb = (seq.match(/C/g) || []).length;
  const gc = ((G + Cb) / length) * 100;
  const tm = calcPrimerTm(seq);

  if (gc < PRIMER_THRESHOLDS.hardMinGC || gc > PRIMER_THRESHOLDS.hardMaxGC) {
    return { rejectReason: `GC% outside acceptable 30–70% (${gc.toFixed(1)}%)` };
  }
  if (tm < PRIMER_THRESHOLDS.hardMinTm || tm > PRIMER_THRESHOLDS.hardMaxTm) {
    return { rejectReason: `Tm outside acceptable 45–72°C (${tm.toFixed(1)}°C)` };
  }

  const maxHomopolymer = getMaxHomopolymer(seq);
  const hasHomopolymer = maxHomopolymer >= PRIMER_THRESHOLDS.homopolymerRun;
  const gcClamp = getGCClampStatus(seq);
  const selfComplementary = hasSelfDimer(seq, 6);
  const potentialHairpin = hasPotentialHairpin(seq, 4, 3);

  let score = 0;
  const penalties: string[] = [];

  if (gc < PRIMER_THRESHOLDS.prefMinGC || gc > PRIMER_THRESHOLDS.prefMaxGC) {
    const dev = gc < PRIMER_THRESHOLDS.prefMinGC ? PRIMER_THRESHOLDS.prefMinGC - gc : gc - PRIMER_THRESHOLDS.prefMaxGC;
    score += 10 + dev * 0.8;
    penalties.push(`GC ${gc.toFixed(1)}% outside 40–60%`);
  } else {
    score += Math.abs(gc - 50) * 0.1;
  }

  if (tm < PRIMER_THRESHOLDS.prefMinTm || tm > PRIMER_THRESHOLDS.prefMaxTm) {
    const dev = tm < PRIMER_THRESHOLDS.prefMinTm ? PRIMER_THRESHOLDS.prefMinTm - tm : tm - PRIMER_THRESHOLDS.prefMaxTm;
    score += 12 + dev * 1.5;
    penalties.push(`Tm ${tm.toFixed(1)}°C outside 55–65°C`);
  } else {
    score += Math.abs(tm - 60) * 0.2;
  }

  score += Math.abs(length - PRIMER_THRESHOLDS.idealLen) * 0.4;

  if (hasHomopolymer) {
    score += 10 + (maxHomopolymer - 3) * 3;
    penalties.push(`Homopolymer run (${maxHomopolymer}×)`);
  }
  if (gcClamp === 'Excessive') {
    score += 8;
    penalties.push('Excessive 3\' GC clamp');
  } else if (gcClamp === 'Weak') {
    score += 3;
    penalties.push('Weak 3\' GC clamp');
  }
  if (selfComplementary) {
    score += 12;
    penalties.push('Self-complementary (≥6 bp)');
  }
  if (potentialHairpin) {
    score += 10;
    penalties.push('Potential hairpin (≥4 bp stem)');
  }

  return {
    candidate: {
      strand, seq, start, end, length, gc, tm,
      maxHomopolymer, hasHomopolymer, gcClamp,
      selfComplementary, potentialHairpin,
      score: Number(score.toFixed(2)),
      penalties,
    },
  };
}

function designPrimers(seq: string):
  | { error: string }
  | {
      bestPair: PrimerPair | null;
      alternatives: PrimerPair[];
      evaluatedFwd: number;
      evaluatedRev: number;
      rejectedSummary: string[];
      noSuitableMessage?: string;
    } {
  const t = seq.trim();
  if (!t) return { error: 'Enter a sequence' };
  if (!validate(t)) return { error: 'Only A, T, G, C' };
  const s = cleanSeq(t);
  if (s.length < PRIMER_THRESHOLDS.minTemplateLen) {
    return { error: `Need at least ${PRIMER_THRESHOLDS.minTemplateLen} bp` };
  }

  const L = s.length;
  const fwdRegionEnd = Math.min(Math.floor(L / 2), 60);
  const revRegionStart = Math.max(Math.ceil(L / 2), L - 60);

  const fwdCandidates: PrimerCandidate[] = [];
  const revCandidates: PrimerCandidate[] = [];
  const seenFwd = new Set<string>();
  const seenRev = new Set<string>();
  const rejectCounts: Record<string, number> = {};
  const addReject = (reason: string) => {
    const key = reason.split(' (')[0];
    rejectCounts[key] = (rejectCounts[key] || 0) + 1;
  };

  for (let len = PRIMER_THRESHOLDS.minLen; len <= PRIMER_THRESHOLDS.maxLen; len++) {
    for (let i = 0; i + len <= fwdRegionEnd; i++) {
      const p = s.slice(i, i + len);
      if (seenFwd.has(p)) continue;
      seenFwd.add(p);
      const ev = evaluatePrimerCandidate(p, 'forward', i + 1, i + len);
      if (ev.candidate) fwdCandidates.push(ev.candidate);
      else if (ev.rejectReason) addReject(ev.rejectReason);
    }
    for (let j = revRegionStart; j + len <= L; j++) {
      const p = revCompDNA(s.slice(j, j + len));
      if (seenRev.has(p)) continue;
      seenRev.add(p);
      const ev = evaluatePrimerCandidate(p, 'reverse', j + 1, j + len);
      if (ev.candidate) revCandidates.push(ev.candidate);
      else if (ev.rejectReason) addReject(ev.rejectReason);
    }
  }

  const sortCand = (a: PrimerCandidate, b: PrimerCandidate) =>
    a.score - b.score || a.start - b.start || a.length - b.length || a.seq.localeCompare(b.seq);
  fwdCandidates.sort(sortCand);
  revCandidates.sort(sortCand);

  const topFwd = fwdCandidates.slice(0, 25);
  const topRev = revCandidates.slice(0, 25);
  const pairs: PrimerPair[] = [];

  for (const f of topFwd) {
    for (const r of topRev) {
      if (f.end >= r.start) continue;
      const deltaTm = Math.abs(f.tm - r.tm);
      if (deltaTm > PRIMER_THRESHOLDS.hardMaxDeltaTm) {
        addReject(`Pair ΔTm > ${PRIMER_THRESHOLDS.hardMaxDeltaTm}°C`);
        continue;
      }
      const potentialHeterodimer = hasHeteroDimer(f.seq, r.seq, 6);
      const warnings: string[] = [];
      let pairScore = f.score + r.score + deltaTm * 2.5;
      if (deltaTm > PRIMER_THRESHOLDS.prefMaxDeltaTm) {
        pairScore += (deltaTm - PRIMER_THRESHOLDS.prefMaxDeltaTm) * 6;
        warnings.push(`ΔTm ${deltaTm.toFixed(1)}°C > ${PRIMER_THRESHOLDS.prefMaxDeltaTm}°C`);
      }
      if (potentialHeterodimer) {
        pairScore += 15;
        warnings.push('Potential heterodimer (complementary overlap)');
      }
      for (const pen of f.penalties) warnings.push(`Fwd: ${pen}`);
      for (const pen of r.penalties) warnings.push(`Rev: ${pen}`);

      pairs.push({
        fwd: f,
        rev: r,
        ampliconLen: r.end - f.start + 1,
        deltaTm: Number(deltaTm.toFixed(2)),
        potentialHeterodimer,
        pairScore: Number(pairScore.toFixed(2)),
        warnings,
      });
    }
  }

  pairs.sort((a, b) =>
    a.pairScore - b.pairScore ||
    a.deltaTm - b.deltaTm ||
    b.ampliconLen - a.ampliconLen ||
    a.fwd.start - b.fwd.start ||
    b.rev.end - a.rev.end ||
    a.fwd.seq.localeCompare(b.fwd.seq) ||
    a.rev.seq.localeCompare(b.rev.seq)
  );

  const rejectedSummary = Object.entries(rejectCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([reason, count]) => `${reason} (${count})`);

  if (pairs.length === 0) {
    return {
      bestPair: null,
      alternatives: [],
      evaluatedFwd: seenFwd.size,
      evaluatedRev: seenRev.size,
      rejectedSummary,
      noSuitableMessage: 'No suitable primer pairs found within acceptable GC (30–70%), Tm (45–72°C), and ΔTm (≤5°C) bounds.',
    };
  }

  const bestPair = pairs[0];
  const alternatives: PrimerPair[] = [];
  const usedKeys = new Set<string>([`${bestPair.fwd.seq}|${bestPair.rev.seq}`]);
  for (let i = 1; i < pairs.length && alternatives.length < 4; i++) {
    const p = pairs[i];
    const key = `${p.fwd.seq}|${p.rev.seq}`;
    if (usedKeys.has(key)) continue;
    // Prefer diverse alternatives (different fwd or rev sequence from already picked)
    if (alternatives.some(a => a.fwd.seq === p.fwd.seq && a.rev.seq === p.rev.seq)) continue;
    usedKeys.add(key);
    alternatives.push(p);
  }

  return {
    bestPair,
    alternatives,
    evaluatedFwd: seenFwd.size,
    evaluatedRev: seenRev.size,
    rejectedSummary,
  };
}

function PrimerTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<Exclude<ReturnType<typeof designPrimers>, { error: string }> | null>(null); const { anim, run } = useFade();
  const onChange = (v: string) => { setSeq(v); setErr(v && !validate(v) ? 'Only A, T, G, C' : ''); };
  const design = () => {
    const res = designPrimers(seq);
    if ('error' in res) { setErr(res.error); setResult(null); return; }
    setErr('');
    setResult(res);
    const bp = res.bestPair;
    publishToolContext('primer', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: bp ? `${bp.ampliconLen} bp amplicon · ΔTm ${bp.deltaTm.toFixed(1)}°C` : 'No suitable primer pair',
          hasBestPair: Boolean(bp),
          evaluatedFwd: res.evaluatedFwd,
          evaluatedRev: res.evaluatedRev,
          ampliconLen: bp?.ampliconLen ?? null,
          deltaTm: bp ? Number(bp.deltaTm.toFixed(2)) : null,
          pairScore: bp?.pairScore ?? null,
          fwdTm: bp ? Number(bp.fwd.tm.toFixed(1)) : null,
          revTm: bp ? Number(bp.rev.tm.toFixed(1)) : null,
          fwdGc: bp ? Number(bp.fwd.gc.toFixed(1)) : null,
          revGc: bp ? Number(bp.rev.gc.toFixed(1)) : null,
          fwdSeq: bp?.fwd.seq ?? null,
          revSeq: bp?.rev.seq ?? null,
          potentialHeterodimer: bp?.potentialHeterodimer ?? null,
        },
        warnings: bp?.warnings ?? res.rejectedSummary.slice(0, 4),
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResult(null); setErr(''); };
  const doExport = () => {
    if (!result || !result.bestPair) return;
    const allPairs = [result.bestPair, ...result.alternatives];
    exportCSV(
      'primers.csv',
      ['Rank', 'Primer', 'Sequence (5\'-3\')', 'Start', 'End', 'Length (bp)', 'GC%', 'Tm (°C)', 'Max Homopolymer', '3\' GC Clamp', 'Self-Comp', 'Hairpin', 'Heterodimer', 'Amplicon (bp)', 'ΔTm (°C)', 'Penalty Score'],
      allPairs.flatMap((pair, idx) => [
        [idx + 1, 'Forward', pair.fwd.seq, pair.fwd.start, pair.fwd.end, pair.fwd.length, pair.fwd.gc.toFixed(1), pair.fwd.tm.toFixed(1), pair.fwd.maxHomopolymer, pair.fwd.gcClamp, pair.fwd.selfComplementary ? 'Yes' : 'No', pair.fwd.potentialHairpin ? 'Yes' : 'No', pair.potentialHeterodimer ? 'Yes' : 'No', pair.ampliconLen, pair.deltaTm.toFixed(1), pair.pairScore],
        [idx + 1, 'Reverse', pair.rev.seq, pair.rev.start, pair.rev.end, pair.rev.length, pair.rev.gc.toFixed(1), pair.rev.tm.toFixed(1), pair.rev.maxHomopolymer, pair.rev.gcClamp, pair.rev.selfComplementary ? 'Yes' : 'No', pair.rev.potentialHairpin ? 'Yes' : 'No', pair.potentialHeterodimer ? 'Yes' : 'No', pair.ampliconLen, pair.deltaTm.toFixed(1), pair.pairScore],
      ])
    );
  };
  function PC({ label, cand, color }: { label: string; cand: PrimerCandidate; color: string }) {
    const flags = [
      cand.hasHomopolymer ? `Homopolymer ${cand.maxHomopolymer}×` : null,
      cand.selfComplementary ? 'Self-comp' : null,
      cand.potentialHairpin ? 'Hairpin' : null,
      cand.gcClamp === 'Excessive' ? 'Excessive 3\' GC' : null,
    ].filter(Boolean) as string[];
    return (
      <View style={[styles.primerCard, { borderColor: color + '55' }]}>
        <View style={styles.primerHeader}>
          <Text style={[styles.primerLabel, { color }]}>{label}</Text>
          <Text style={styles.primerStat}>pos {cand.start}–{cand.end}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Text selectable style={[styles.monoSeq, { color, fontSize: 13 }]}>{cand.seq}</Text>
        </ScrollView>
        <View style={[styles.primerStats, { flexWrap: 'wrap' }]}>
          <Text style={styles.primerStat}>{cand.length} bp</Text>
          <Text style={styles.primerStat}>GC: <Text style={{ color }}>{cand.gc.toFixed(1)}%</Text></Text>
          <Text style={styles.primerStat}>Tm: <Text style={{ color }}>{cand.tm.toFixed(1)}°C</Text></Text>
          <Text style={styles.primerStat}>3' Clamp: <Text style={{ color: cand.gcClamp === 'Good' ? C.green : C.gold }}>{cand.gcClamp}</Text></Text>
          <Text style={styles.primerStat}>Run: {cand.maxHomopolymer}×</Text>
        </View>
        {flags.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {flags.map((f, idx) => (
              <View key={idx} style={styles.warnTag}><Text style={styles.warnTagText}>⚠ {f}</Text></View>
            ))}
          </View>
        )}
      </View>
    );
  }
  return (
    <ToolWithInsights testID="primer-insights-panel" insight={buildPrimerInsights(result)}>
      <Card>
        <Pill label="PRIMER DESIGN · CANDIDATE SEARCH" />
        <Text style={styles.cardTitle}>Primer Designer</Text>
        <Text style={styles.cardDesc}>
          Sliding-window DNA primer search (18–25 bp, preferred 40–60% GC, 55–65°C Tm, ΔTm ≤ 2°C). Uses Basic Tm (~50 mM Na⁺; no salt/Mg²⁺, primer concentration, or nearest-neighbor ΔG modeling) and heuristic reverse-complement warnings (not thermodynamic folding or specificity checks).
        </Text>
        <SequenceTypeSelector value="DNA" options={['DNA']} onChange={() => {}} testIDPrefix="primer-seqtype" note="DNA template only" />
        <SequenceFileUpload
          testIDPrefix="primer-upload"
          allowedTypes={['DNA']}
          onApplyRecord={({ sequence }) => {
            setSeq(sequence);
            setResult(null);
            setErr(getSequenceValidationError(sequence, 'DNA'));
          }}
          onClear={clear}
        />
        <SeqInput testID="primer-sequence-input" errorTestID="primer-error" seqType="DNA" value={seq} onChange={onChange} error={err} />
        <View style={styles.btnRow}><Btn testID="primer-design-button" title="Design Primers" onPress={design} /><ClearBtn testID="primer-clear-button" onPress={clear} /></View>
      </Card>
      {result && (
        <Animated.View style={{ opacity: anim }}>
          {!result.bestPair ? (
            <Card testID="primer-no-result">
              <Text style={styles.resultTitle}>No Suitable Primer Pairs</Text>
              <Text style={[styles.cardDesc, { marginTop: 6 }]}>{result.noSuitableMessage}</Text>
              <Text style={styles.tmNote}>Evaluated {result.evaluatedFwd} forward & {result.evaluatedRev} reverse candidates.</Text>
              {result.rejectedSummary.length > 0 && (
                <View style={[styles.noticeBox, { marginTop: 10 }]}>
                  <Text style={styles.noticeTxt}>Rejected reasons: {result.rejectedSummary.join(' · ')}</Text>
                </View>
              )}
            </Card>
          ) : (
            <>
              <Card testID="primer-result">
                <View style={styles.resultHeader}>
                  <Text style={styles.resultTitle}>Best Primer Pair</Text>
                  <Text style={styles.ampLen}>Amplicon: {result.bestPair.ampliconLen} bp</Text>
                </View>
                <PC label="→ Forward Primer (5'→3')" cand={result.bestPair.fwd} color={C.accent} />
                <View style={{ height: 10 }} />
                <PC label="← Reverse Primer (5'→3')" cand={result.bestPair.rev} color={C.gold} />
                <View style={[styles.tmCard, { marginTop: 12 }]}>
                  <Text style={styles.tmLabel}>ΔTm (Basic approx.) · Penalty Score {result.bestPair.pairScore}</Text>
                  <Text style={[styles.tmValue, { color: result.bestPair.deltaTm > 2 ? C.warn : C.green }]}>{result.bestPair.deltaTm.toFixed(1)} °C</Text>
                  <Text style={styles.tmNote}>
                    {result.bestPair.deltaTm <= 2 ? '✓ ΔTm ≤ 2°C' : '⚠ ΔTm > 2°C'}
                    {result.bestPair.potentialHeterodimer ? ' · ⚠ Potential heterodimer' : ' · ✓ No ≥6 bp / 3\'-4 bp heterodimer'}
                  </Text>
                </View>
                {result.bestPair.warnings.length > 0 && (
                  <View style={[styles.noticeBox, { marginTop: 10 }]}>
                    <Text style={styles.noticeTxt}>Penalties/Warnings: {result.bestPair.warnings.join(' · ')}</Text>
                  </View>
                )}
                <Text style={[styles.tmNote, { marginTop: 8 }]}>
                  Searched {result.evaluatedFwd} fwd × {result.evaluatedRev} rev unique candidates (18–25 bp).
                </Text>
                <View style={{ marginTop: 12 }}><ExportBtn testID="primer-export-button" onPress={doExport} /></View>
              </Card>
              {result.alternatives.length > 0 && (
                <Card testID="primer-alternatives">
                  <Text style={styles.resultTitle}>Alternative Pairs ({result.alternatives.length})</Text>
                  {result.alternatives.map((pair, idx) => (
                    <View key={`${pair.fwd.seq}-${pair.rev.seq}`} style={[styles.enzymeRow, { flexDirection: 'column', alignItems: 'stretch', gap: 4 }, idx === result.alternatives.length - 1 && { borderBottomWidth: 0 }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={styles.enzymeName}>#{idx + 2} · {pair.ampliconLen} bp</Text>
                        <Text style={styles.enzymePos}>ΔTm {pair.deltaTm.toFixed(1)}°C · Score {pair.pairScore}</Text>
                      </View>
                      <Text selectable style={[styles.monoSeq, { color: C.accent, fontSize: 11 }]}>F ({pair.fwd.length}bp, {pair.fwd.gc.toFixed(0)}%, {pair.fwd.tm.toFixed(1)}°C): {pair.fwd.seq}</Text>
                      <Text selectable style={[styles.monoSeq, { color: C.gold, fontSize: 11 }]}>R ({pair.rev.length}bp, {pair.rev.gc.toFixed(0)}%, {pair.rev.tm.toFixed(1)}°C): {pair.rev.seq}</Text>
                    </View>
                  ))}
                </Card>
              )}
            </>
          )}
        </Animated.View>
      )}
    </ToolWithInsights>
  );
}

function analyzeCodonUsage(seq: string, seqType: 'DNA' | 'RNA' = 'DNA') {
  const t = seq.trim();
  if (!t) return { error: 'Enter a sequence' };
  const valid = seqType === 'DNA' ? validate(t) : /^[AUGCaugc\s]*$/.test(t);
  if (!valid) return { error: seqType === 'DNA' ? 'Only A, T, G, C' : 'Only A, U, G, C' };
  const s = seqType === 'DNA' ? cleanSeq(t) : t.toUpperCase().replace(/[^AUGC]/g, '');
  if (s.length < 3) return { error: 'Need at least 3 bases' };
  const counts: Record<string, number> = {};
  let total = 0;
  for (let i = 0; i + 2 < s.length; i += 3) { const c = s.slice(i, i + 3); counts[c] = (counts[c] || 0) + 1; total++; }
  const table = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([codon, count]) => ({ codon, aa: CODON_TABLE[seqType === 'RNA' ? codon.replace(/U/g, 'T') : codon] ?? '???', count, pct: ((count / total) * 100).toFixed(1) }));
  return { table, total, remainder: s.length % 3, seqType };
}

function CodonTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<'DNA' | 'RNA'>('DNA');
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<any>(null); const { anim, run } = useFade();
  const onSelectType = (next: SequenceType) => {
    const t = next === 'RNA' ? 'RNA' : 'DNA';
    setSeqType(t);
    setResult(null);
    setErr(getSequenceValidationError(seq, t));
  };
  const onChange = (v: string) => { setSeq(v); setErr(getSequenceValidationError(v, seqType)); };
  const calc = () => {
    const res = analyzeCodonUsage(seq, seqType);
    if ('error' in res) { setErr(res.error); return; }
    setErr('');
    setResult(res);
    const top = res.table[0];
    publishToolContext('codon', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${seqType} · ${res.total} codons${top ? ` · top ${top.codon} (${top.aa})` : ''}`,
          seqType,
          totalCodons: res.total,
          distinctCodons: res.table.length,
          topCodon: top?.codon ?? null,
          topAA: top?.aa ?? null,
          topPct: top?.pct ?? null,
          remainderBases: res.remainder,
          topCodons: res.table.slice(0, 5).map((r: any) => `${r.codon}(${r.aa}):${r.count}/${r.pct}%`),
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResult(null); setErr(''); };
  const doExport = () => { if (!result) return; exportCSV('codon_usage.csv', ['Codon', 'Amino Acid', 'Count', 'Frequency (%)'], result.table.map((r: any) => [r.codon, r.aa, r.count, r.pct])); };
  return (<ToolWithInsights testID="codon-insights-panel" insight={buildCodonInsights(result)}><Card><Pill label="CODON USAGE" /><Text style={styles.cardTitle}>Codon Usage Table</Text><Text style={styles.cardDesc}>Codon frequency breakdown of the submitted {seqType} sequence ({SEQUENCE_TYPE_META[seqType].allowedChars}, frame +1, complete codons only; not species reference usage).</Text>
    <SequenceTypeSelector value={seqType} options={['DNA', 'RNA']} onChange={onSelectType} testIDPrefix="codon-seqtype" />
    <SequenceFileUpload
      testIDPrefix="codon-upload"
      allowedTypes={['DNA', 'RNA']}
      onApplyRecord={({ sequence, detectedType }) => {
        const t = detectedType === 'RNA' ? 'RNA' : 'DNA';
        setSeqType(t);
        setSeq(sequence);
        setResult(null);
        setErr(getSequenceValidationError(sequence, t));
      }}
      onClear={clear}
    />
    <SeqInput testID="codon-sequence-input" errorTestID="codon-error" seqType={seqType} value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="codon-analyze-button" title="Analyze" onPress={calc} /><ClearBtn testID="codon-clear-button" onPress={clear} /></View></Card>
    {result && (<Animated.View style={{ opacity: anim }}><Card testID="codon-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Codon Table ({result.seqType})</Text><View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}><Text style={[styles.badgeText, { color: C.accent }]}>{result.total} codons</Text></View></View>
      <View style={styles.codonTableHeader}><Text style={[styles.codonTH, { flex: 1.2 }]}>CODON</Text><Text style={[styles.codonTH, { flex: 1.5 }]}>AA</Text><Text style={[styles.codonTH, { flex: 0.8, textAlign: 'right' }]}>COUNT</Text><Text style={[styles.codonTH, { flex: 1, textAlign: 'right' }]}>FREQ</Text></View>
      {result.table.map((row: any, i: number) => (<View key={i} style={[styles.codonTableRow, i % 2 === 0 && { backgroundColor: C.surface2 }]}><Text style={[styles.codonTD, { flex: 1.2, fontFamily: 'monospace', color: C.accent }]}>{row.codon}</Text><Text style={[styles.codonTD, { flex: 1.5, color: AA_COLOR[row.aa] ?? C.text }]}>{row.aa}</Text><Text style={[styles.codonTD, { flex: 0.8, textAlign: 'right', color: C.white }]}>{row.count}</Text><Text style={[styles.codonTD, { flex: 1, textAlign: 'right', color: C.muted }]}>{row.pct}%</Text></View>))}
      {result.remainder > 0 && <Text style={[styles.tmNote, { marginTop: 10 }]}>Frame +1 · {result.remainder} trailing base{result.remainder > 1 ? 's' : ''} excluded (incomplete codon)</Text>}
      <View style={{ marginTop: 12 }}><ExportBtn testID="codon-export-button" onPress={doExport} /></View>
    </Card></Animated.View>)}
  </ToolWithInsights>);
}

function calculateMolecularWeight(seq: string, seqType: 'DNA' | 'RNA' | 'Protein' = 'DNA') {
  const t = seq.trim();
  if (!t) return { error: 'Enter a sequence' };
  if (seqType === 'DNA') {
    if (!validate(t)) return { error: 'Only A, T, G, C' };
    const s = cleanSeq(t);
    if (!s.length) return { error: 'No valid bases' };
    const A = (s.match(/A/g) || []).length, T = (s.match(/T/g) || []).length, G = (s.match(/G/g) || []).length, Cb = (s.match(/C/g) || []).length;
    const ssMW = A * MW_TABLE.A + T * MW_TABLE.T + G * MW_TABLE.G + Cb * MW_TABLE.C - 61.96;
    const compMW = T * MW_TABLE.A + A * MW_TABLE.T + Cb * MW_TABLE.G + G * MW_TABLE.C - 61.96;
    const dsMW = ssMW + compMW;
    return { A, T, G, C: Cb, len: s.length, ssMW: ssMW.toFixed(1), dsMW: dsMW.toFixed(1), ssMWNum: ssMW, dsMWNum: dsMW, seqType: 'DNA' as const };
  }
  if (seqType === 'RNA') {
    if (!validateSequenceByType(t, 'RNA')) return { error: SEQUENCE_TYPE_META.RNA.invalidError };
    const s = cleanSequenceByType(t, 'RNA');
    if (!s.length) return { error: 'No valid bases' };
    const A = (s.match(/A/g) || []).length, U = (s.match(/U/g) || []).length, G = (s.match(/G/g) || []).length, Cb = (s.match(/C/g) || []).length;
    const ssMW = A * RNA_MW_TABLE.A + U * RNA_MW_TABLE.U + G * RNA_MW_TABLE.G + Cb * RNA_MW_TABLE.C - 61.96;
    return { A, U, G, C: Cb, len: s.length, ssMW: ssMW.toFixed(1), ssMWNum: ssMW, seqType: 'RNA' as const };
  }
  if (!validateSequenceByType(t, 'Protein')) return { error: SEQUENCE_TYPE_META.Protein.invalidError };
  const s = cleanSequenceByType(t, 'Protein');
  if (!s.length) return { error: 'No valid residues' };
  let sum = 18.015;
  for (const ch of s) sum += AA_MW_TABLE[ch] ?? 0;
  return { len: s.length, mw: sum.toFixed(1), mwNum: sum, seqType: 'Protein' as const };
}

function MWTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<SequenceType>('DNA');
  const [seq, setSeq] = useState(''); const [err, setErr] = useState(''); const [result, setResult] = useState<any>(null); const { anim, run } = useFade();
  const onSelectType = (next: SequenceType) => {
    setSeqType(next);
    setResult(null);
    setErr(getSequenceValidationError(seq, next));
  };
  const onChange = (v: string) => { setSeq(v); setErr(getSequenceValidationError(v, seqType)); };
  const calc = () => {
    const res = calculateMolecularWeight(seq, seqType);
    if ('error' in res) { setErr(res.error); return; }
    setErr('');
    setResult(res);
    publishToolContext('mw', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline:
            res.seqType === 'Protein'
              ? `Protein · ${res.len} aa · ${(res.mwNum / 1000).toFixed(2)} kDa`
              : res.seqType === 'RNA'
                ? `RNA · ${res.len} nt · ${(res.ssMWNum / 1000).toFixed(2)} kDa`
                : `DNA · ${res.len} bp · ss ${(res.ssMWNum / 1000).toFixed(2)} kDa`,
          seqType: res.seqType,
          length: res.len,
          ssMwDa: res.seqType === 'Protein' ? null : Number(res.ssMW),
          dsMwDa: res.seqType === 'DNA' ? Number(res.dsMW) : null,
          proteinMwDa: res.seqType === 'Protein' ? Number(res.mw) : null,
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };
  const clear = () => { setSeq(''); setResult(null); setErr(''); };
  const doExport = () => {
    if (!result) return;
    if (result.seqType === 'Protein') {
      exportCSV('molecular_weight.csv', ['Property', 'Value'], [['Type', 'Protein'], ['Length (aa)', result.len], ['MW (Da)', result.mw], ['MW (kDa)', (result.mwNum / 1000).toFixed(2)]]);
      return;
    }
    if (result.seqType === 'RNA') {
      exportCSV('molecular_weight.csv', ['Property', 'Value'], [['Type', 'RNA'], ['Length (nt)', result.len], ['A count', result.A], ['U count', result.U], ['G count', result.G], ['C count', result.C], ['ssRNA MW (Da)', result.ssMW], ['ssRNA MW (kDa)', (result.ssMWNum / 1000).toFixed(2)]]);
      return;
    }
    exportCSV('molecular_weight.csv', ['Property', 'Value'], [['Type', 'DNA'], ['Length (bp)', result.len], ['A count', result.A], ['T count', result.T], ['G count', result.G], ['C count', result.C], ['ssDNA MW (Da)', result.ssMW], ['dsDNA MW (Da)', result.dsMW], ['ssDNA MW (kDa)', (result.ssMWNum / 1000).toFixed(2)], ['dsDNA MW (kDa)', (result.dsMWNum / 1000).toFixed(2)]]);
  };
  return (<ToolWithInsights testID="mw-insights-panel" insight={buildMWInsights(result)}><Card><Pill label="MOLECULAR WEIGHT" /><Text style={styles.cardTitle}>MW Calculator</Text><Text style={styles.cardDesc}>Approximate molecular weight for {seqType === 'DNA' ? "unmodified linear 5'-OH/3'-OH ssDNA and dsDNA" : seqType === 'RNA' ? "unmodified linear 5'-OH/3'-OH ssRNA" : 'neutral polypeptide chains (+18.02 Da terminal H₂O)'}.</Text>
    <SequenceTypeSelector value={seqType} options={['DNA', 'RNA', 'Protein']} onChange={onSelectType} testIDPrefix="mw-seqtype" />
    <SequenceFileUpload
      testIDPrefix="mw-upload"
      allowedTypes={['DNA', 'RNA', 'Protein']}
      onApplyRecord={({ sequence, detectedType }) => {
        setSeqType(detectedType);
        setSeq(sequence);
        setResult(null);
        setErr(getSequenceValidationError(sequence, detectedType));
      }}
      onClear={clear}
    />
    <SeqInput testID="mw-sequence-input" errorTestID="mw-error" seqType={seqType} value={seq} onChange={onChange} error={err} /><View style={styles.btnRow}><Btn testID="mw-calculate-button" title="Calculate MW" onPress={calc} /><ClearBtn testID="mw-clear-button" onPress={clear} /></View></Card>
    {result && (<Animated.View style={{ opacity: anim }}><Card testID="mw-result"><Text style={styles.resultTitle}>Molecular Weight ({result.seqType})</Text>
      {result.seqType === 'Protein' ? (
        <>
          <View style={styles.statsRow}><StatCard label="Length" value={result.len + ' aa'} color={C.accent} /><StatCard label="Protein" value={(result.mwNum / 1000).toFixed(2) + ' kDa'} color={C.purple} /><StatCard label="Mass (Da)" value={result.mw} color={C.gold} /></View>
          <Text style={[styles.tmNote, { marginBottom: 12 }]}>Average neutral amino acid residue masses (+18.015 Da for N/C-terminal H₂O).</Text>
        </>
      ) : result.seqType === 'RNA' ? (
        <>
          <View style={styles.statsRow}><StatCard label="Length" value={result.len + ' nt'} color={C.accent} /><StatCard label="ssRNA" value={(result.ssMWNum / 1000).toFixed(2) + ' kDa'} color={C.purple} /></View>
          <View style={styles.mwDetail}>{(['A', 'U', 'G', 'C'] as const).map(b => (<View key={b} style={styles.mwRow}><View style={[styles.baseDot, { backgroundColor: BASE_COLOR[b], width: 10, height: 10, borderRadius: 5 }]} /><Text style={[styles.mwBase, { color: BASE_COLOR[b] }]}>{b}</Text><Text style={styles.mwCount}>{result[b]} residues</Text><Text style={styles.mwMass}>{(result[b] * RNA_MW_TABLE[b]).toFixed(1)} Da</Text></View>))}</View>
          <Text style={[styles.tmNote, { marginBottom: 12 }]}>Approx. anhydrous rNMP residue masses (−61.96 Da for unmodified 5'-OH/3'-OH ssRNA).</Text>
        </>
      ) : (
        <>
          <View style={styles.statsRow}><StatCard label="Length" value={result.len + ' bp'} color={C.accent} /><StatCard label="ssDNA" value={(result.ssMWNum / 1000).toFixed(2) + ' kDa'} color={C.purple} /><StatCard label="dsDNA" value={(result.dsMWNum / 1000).toFixed(2) + ' kDa'} color={C.gold} /></View>
          <View style={styles.mwDetail}>{(['A', 'T', 'G', 'C'] as const).map(b => (<View key={b} style={styles.mwRow}><View style={[styles.baseDot, { backgroundColor: BASE_COLOR[b], width: 10, height: 10, borderRadius: 5 }]} /><Text style={[styles.mwBase, { color: BASE_COLOR[b] }]}>{b}</Text><Text style={styles.mwCount}>{result[b]} residues</Text><Text style={styles.mwMass}>{(result[b] * MW_TABLE[b]).toFixed(1)} Da</Text></View>))}</View>
          <Text style={[styles.tmNote, { marginBottom: 12 }]}>Approx. anhydrous dNMP residue masses (−61.96 Da per unmodified 5'-OH/3'-OH strand).</Text>
        </>
      )}
      <ExportBtn testID="mw-export-button" onPress={doExport} /></Card></Animated.View>)}
  </ToolWithInsights>);
}

function FastaTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqs, setSeqs] = useState<FastaSeq[]>([]);
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState('');
  const [selected, setSelected] = useState<FastaSeq | null>(null);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'list' | 'stats' | 'align'>('list');
  const [alnIdx1, setAlnIdx1] = useState(0);
  const [alnIdx2, setAlnIdx2] = useState(1);
  const [alnResult, setAlnResult] = useState<(ReturnType<typeof alignSeqs> & { truncated: boolean }) | null>(null);
  const { anim, run } = useFade();

  const pickFile = async () => {
    try {
      const picked = await pickAndReadSequenceFile();
      if (picked.canceled || !('rawText' in picked)) return;
      setLoading(true);
      const parsedFile = parseSequenceFileContent(picked.rawText, picked.fileName);
      const parsed: FastaSeq[] = parsedFile.records.map((rec) => {
        const type: FastaSeq['type'] =
          rec.detectedType === 'DNA' || rec.detectedType === 'RNA' || rec.detectedType === 'Protein'
            ? rec.detectedType
            : 'Unknown';
        const G = (rec.sequence.match(/G/g) || []).length;
        const Cb = (rec.sequence.match(/C/g) || []).length;
        const gc = (type === 'DNA' || type === 'RNA') ? ((G + Cb) / rec.length) * 100 : 0;
        return {
          id: rec.id,
          description: rec.description,
          sequence: rec.sequence,
          length: rec.length,
          gc,
          type,
        };
      });
      setSeqs(parsed); setFileName(picked.fileName); setSelected(null); setAlnResult(null);
      const dnaIdxs = parsed.map((s, i) => s.type === 'DNA' ? i : -1).filter(i => i !== -1);
      if (dnaIdxs.length >= 2) { setAlnIdx1(dnaIdxs[0]); setAlnIdx2(dnaIdxs[1]); }
      const st = computeFastaStats(parsed);
      publishToolContext('fasta', {
        status: 'ready',
        data: {
          kind: 'generic',
          summary: {
            headline: `${picked.fileName} · ${st.total} sequence${st.total === 1 ? '' : 's'}`,
            fileName: picked.fileName,
            totalSequences: st.total,
            dnaCount: st.dna,
            rnaCount: st.rna,
            proteinCount: st.protein,
            avgLength: Number(st.avgLen),
            minLength: st.minLen,
            maxLength: st.maxLen,
            avgGcPct: Number(st.avgGC),
            recordIds: parsed.slice(0, 8).map(r => `${r.id}(${r.type},${r.length})`),
          },
          warnings: [],
          activeError: null,
        },
      });
      run(); setLoading(false);
    } catch (e: unknown) {
      showAlert('Parse Error', e instanceof Error ? e.message : 'Could not read file.');
      setLoading(false);
    }
  };
  const clearAll = () => { setSeqs([]); setFileName(''); setSelected(null); setFilter(''); setAlnResult(null); };
  const filtered = seqs.filter(s => s.id.toLowerCase().includes(filter.toLowerCase()) || s.description.toLowerCase().includes(filter.toLowerCase()));
  const stats = seqs.length > 0 ? computeFastaStats(seqs) : null;
  const doExportStats = () => { if (!stats) return; exportCSV('fasta_stats.csv', ['ID', 'Description', 'Type', 'Length', 'GC%'], seqs.map(s => [s.id, s.description, s.type, s.length, s.gc.toFixed(2)])); };
  const runAlign = () => {
    if (seqs.length < 2 || !seqs[alnIdx1] || !seqs[alnIdx2]) return;
    if (seqs[alnIdx1].type !== 'DNA' || seqs[alnIdx2].type !== 'DNA') {
      showAlert('DNA Only', 'Pairwise alignment requires two DNA sequences.');
      return;
    }
    const raw1 = cleanSeq(seqs[alnIdx1].sequence);
    const raw2 = cleanSeq(seqs[alnIdx2].sequence);
    if (!raw1 || !raw2) { showAlert('Error', 'Selected sequences contain no valid A/T/G/C DNA bases.'); return; }
    const truncated = raw1.length > 200 || raw2.length > 200;
    setAlnResult({ ...alignSeqs(raw1.slice(0, 200), raw2.slice(0, 200)), truncated });
  };
  const doExportAlign = () => { if (!alnResult) return; exportText('fasta_alignment.txt', `FASTA Pairwise Alignment\nSeq1: ${seqs[alnIdx1]?.id}\nSeq2: ${seqs[alnIdx2]?.id}\nIdentity: ${alnResult.identity}%  Matches: ${alnResult.matches}  Score: ${alnResult.score}\n\nSeq1  ${alnResult.a1}\n      ${alnResult.mid}\nSeq2  ${alnResult.a2}`); };

  function GCDistChart() {
    if (!stats) return null;
    const max = Math.max(...stats.gcBuckets.map(b => b.count), 1);
    return (<View><SectionTitle t="GC% DISTRIBUTION" /><View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 80, marginBottom: 16 }}>{stats.gcBuckets.map((b, i) => { const h = Math.max((b.count / max) * 70, 2); const colors = [C.warn, C.gold, C.accent, C.accent2, C.purple]; return (<View key={i} style={{ flex: 1, alignItems: 'center', gap: 3 }}><Text style={{ color: C.muted, fontSize: 9 }}>{b.count}</Text><View style={{ width: '100%', height: h, backgroundColor: colors[i], borderRadius: 3 }} /><Text style={{ color: C.muted, fontSize: 8, textAlign: 'center' }} numberOfLines={2}>{b.label}</Text></View>); })}</View></View>);
  }

  return (<ScrollView contentContainerStyle={styles.tabContent}>
    <Card>
      <Pill label="FASTA FILE TOOLS" />
      <Text style={styles.cardTitle}>Multi-Sequence FASTA Parser</Text>
      <Text style={styles.cardDesc}>Upload a .fasta / .fa / .fna / .faa file to parse, browse, align, and export all sequences.</Text>
      <TouchableOpacity testID="fasta-upload-button" style={styles.uploadBox} onPress={pickFile} activeOpacity={0.8}>
        {loading ? <ActivityIndicator color={C.accent} size="large" /> : <>
          <View style={styles.uploadIconBox}><LucideIcon name='upload' size={22} color={C.accent} /></View>
          <Text style={styles.uploadText}>{fileName || 'Tap to upload FASTA file'}</Text>
          <Text style={styles.uploadSub}>.fasta  .fa  .fna  .faa  .txt</Text>
        </>}
      </TouchableOpacity>
      {seqs.length > 0 && <View style={styles.btnRow}><Btn testID="fasta-upload-new-button" title="Upload New" onPress={pickFile} /><ClearBtn testID="fasta-clear-button" onPress={clearAll} /></View>}
    </Card>
    {seqs.length > 0 && (<Card><View style={[styles.btnRow, { marginTop: 0 }]}>{(['list', 'stats', 'align'] as const).map(v => (<TouchableOpacity key={v} testID={`fasta-view-${v}`} style={[styles.modeBtn, view === v && styles.modeBtnActive]} onPress={() => setView(v)} activeOpacity={0.8}><Text style={[styles.modeBtnText, view === v && { color: C.onAccent }]}>{v === 'list' ? 'List' : v === 'stats' ? 'Stats' : 'Align'}</Text></TouchableOpacity>))}</View></Card>)}
    {seqs.length > 0 && view === 'list' && (<Animated.View style={{ opacity: anim }}><Card testID="fasta-list-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Sequences ({filtered.length})</Text><ExportBtn testID="fasta-export-csv-button" onPress={doExportStats} label="Export CSV" /></View><TextInput testID="fasta-filter-input" value={filter} onChangeText={setFilter} placeholder="Search by ID or description…" placeholderTextColor={C.muted} style={[styles.input, { minHeight: 42, marginBottom: 12 }]} />{filtered.slice(0, 50).map((s, i) => (<TouchableOpacity key={`${s.id}-${i}`} onPress={() => setSelected(selected === s ? null : s)} style={[styles.fastaRow, selected === s && { backgroundColor: C.accentDim, borderColor: C.accent, borderWidth: 1 }]}><View style={styles.fastaLeft}><View style={[styles.typeBadge, { borderColor: TYPE_COLOR[s.type] }]}><Text style={[styles.typeBadgeText, { color: TYPE_COLOR[s.type] }]}>{s.type}</Text></View><Text style={styles.fastaId} numberOfLines={1}>{s.id}</Text>{s.description ? <Text style={styles.fastaDesc} numberOfLines={1}>{s.description}</Text> : null}</View><View style={styles.fastaRight}><Text style={styles.fastaLen}>{s.length.toLocaleString()}</Text><Text style={styles.fastaLenUnit}>{s.type === 'Protein' ? 'aa' : 'bp'}</Text>{(s.type === 'DNA' || s.type === 'RNA') && <Text style={styles.fastaGC}>GC {s.gc.toFixed(1)}%</Text>}</View></TouchableOpacity>))}{filtered.length > 50 && <Text style={[styles.cardDesc, { textAlign: 'center', marginTop: 8 }]}>Showing first 50 of {filtered.length} — use search to filter</Text>}</Card>
      {selected && (<Card style={{ borderColor: C.accent }}><View style={styles.resultHeader}><Text style={styles.resultTitle}>{selected.id}</Text><View style={[styles.badge, { backgroundColor: TYPE_COLOR[selected.type] + '22', borderColor: TYPE_COLOR[selected.type] }]}><Text style={[styles.badgeText, { color: TYPE_COLOR[selected.type] }]}>{selected.type}</Text></View></View>{selected.description ? <Text style={[styles.cardDesc, { marginBottom: 12 }]}>{selected.description}</Text> : null}<View style={styles.statsRow}><StatCard label="Length" value={selected.length.toLocaleString() + (selected.type === 'Protein' ? ' aa' : ' bp')} color={C.accent} />{(selected.type === 'DNA' || selected.type === 'RNA') && <StatCard label="GC Content" value={selected.gc.toFixed(2) + '%'} color={C.gold} />}</View><Text style={styles.inputLabel}>SEQUENCE PREVIEW (first 200 chars)</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.monoBox}><Text style={[styles.monoSeq, { color: TYPE_COLOR[selected.type], fontSize: 12 }]}>{selected.sequence.slice(0, 200)}{selected.sequence.length > 200 ? '…' : ''}</Text></ScrollView>{(selected.type === 'DNA' || selected.type === 'RNA') && (() => { const s = selected.sequence; const tBase = selected.type === 'RNA' ? 'U' : 'T'; const A = (s.match(/A/g) || []).length, T = (s.match(new RegExp(tBase, 'g')) || []).length, G = (s.match(/G/g) || []).length, Cb = (s.match(/C/g) || []).length; return (<View><SectionTitle t="BASE COMPOSITION" /><View style={styles.baseRow}>{[['A', A], [tBase, T], ['G', G], ['C', Cb]].map(([b, cnt]) => <BaseTag key={b as string} base={b as string} count={cnt as number} total={s.length} />)}</View></View>); })()}<ExportBtn testID="fasta-export-selected-button" onPress={() => exportText(`${selected.id}.fasta`, `>${selected.id} ${selected.description}\n${selected.sequence}`)} label="Export FASTA" /></Card>)}
    </Animated.View>)}
    {seqs.length > 0 && view === 'stats' && stats && (<Animated.View style={{ opacity: anim }}><Card testID="fasta-stats-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Statistics Dashboard</Text><ExportBtn onPress={doExportStats} /></View><View style={styles.statsRow}><StatCard label="Total Seqs" value={String(stats.total)} color={C.accent} /><StatCard label="Avg Length" value={stats.avgLen + ' bp'} color={C.purple} /><StatCard label="Avg GC%" value={stats.avgGC + '%'} color={C.gold} /></View><View style={styles.statsRow}><StatCard label="DNA" value={String(stats.dna)} color={C.accent} /><StatCard label="RNA" value={String(stats.rna)} color={C.gold} /><StatCard label="Protein" value={String(stats.protein)} color={C.purple} /></View><View style={styles.statsRow}><StatCard label="Max Length" value={stats.maxLen.toLocaleString() + ' bp'} color={C.green} /><StatCard label="Min Length" value={stats.minLen.toLocaleString() + ' bp'} color={C.warn} /></View><GCDistChart /><View style={[styles.monoBox, { marginTop: 4 }]}><Text style={[styles.monoLabel, { color: C.green }]}>LONGEST — {stats.longest.id}</Text><Text style={{ color: C.text, fontSize: 12 }}>{stats.longest.length.toLocaleString()} bp · GC {stats.longest.gc.toFixed(1)}%</Text></View><View style={[styles.monoBox, { marginTop: 8 }]}><Text style={[styles.monoLabel, { color: C.warn }]}>SHORTEST — {stats.shortest.id}</Text><Text style={{ color: C.text, fontSize: 12 }}>{stats.shortest.length.toLocaleString()} bp · GC {stats.shortest.gc.toFixed(1)}%</Text></View></Card></Animated.View>)}
    {seqs.length > 0 && view === 'align' && (<Animated.View style={{ opacity: anim }}><Card testID="fasta-align-result"><Text style={styles.resultTitle}>Pairwise Alignment from FASTA</Text><Text style={styles.cardDesc}>Select two DNA sequences from your file and align them (max 200 bp each).</Text>{seqs.filter(s => s.type === 'DNA').length < 2 ? <Text style={styles.cardDesc}>At least 2 DNA sequences are required for pairwise alignment.</Text> : <><Text style={styles.inputLabel}>SEQUENCE 1</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}><View style={{ flexDirection: 'row', gap: 6 }}>{seqs.map((s, idx) => s.type === 'DNA' ? (<TouchableOpacity key={`${s.id}-${idx}`} onPress={() => setAlnIdx1(idx)} style={[styles.seqPickerBtn, alnIdx1 === idx && styles.seqPickerBtnActive]}><Text style={[styles.seqPickerText, alnIdx1 === idx && { color: C.onAccent }]} numberOfLines={1}>{s.id}</Text></TouchableOpacity>) : null)}</View></ScrollView><Text style={styles.inputLabel}>SEQUENCE 2</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}><View style={{ flexDirection: 'row', gap: 6 }}>{seqs.map((s, idx) => s.type === 'DNA' ? (<TouchableOpacity key={`${s.id}-${idx}`} onPress={() => setAlnIdx2(idx)} style={[styles.seqPickerBtn, alnIdx2 === idx && styles.seqPickerBtnActive]}><Text style={[styles.seqPickerText, alnIdx2 === idx && { color: C.onAccent }]} numberOfLines={1}>{s.id}</Text></TouchableOpacity>) : null)}</View></ScrollView><Btn testID="fasta-run-alignment-button" title="Run Alignment" onPress={runAlign} />{alnResult && (<View style={{ marginTop: 14 }}>{alnResult.truncated && <Text style={[styles.tmNote, { marginBottom: 10, color: C.gold }]}>Notice: sequences longer than 200 bp were aligned using their first 200 bp.</Text>}<View style={styles.statsRow}><StatCard label="Identity" value={alnResult.identity + '%'} color={C.accent} /><StatCard label="Matches" value={String(alnResult.matches)} color={C.green} /><StatCard label="Score" value={String(alnResult.score)} color={C.purple} /></View><Text style={styles.inputLabel}>ALIGNMENT</Text><View style={styles.alignBox}><ScrollView horizontal showsHorizontalScrollIndicator><View><Text style={[styles.alignSeq, { color: C.accent }]}>{seqs[alnIdx1]?.id.slice(0, 8).padEnd(8)}  {alnResult.a1}</Text><Text style={styles.alignMid}>{''.padEnd(10)}  {alnResult.mid}</Text><Text style={[styles.alignSeq, { color: C.gold }]}>{seqs[alnIdx2]?.id.slice(0, 8).padEnd(8)}  {alnResult.a2}</Text></View></ScrollView></View><ExportBtn testID="fasta-export-alignment-button" onPress={doExportAlign} label="Export Alignment TXT" /></View>)}</>}</Card></Animated.View>)}
  </ScrollView>);
}

interface PDBAtom { serial: number; name: string; resName: string; chain: string; resSeq: number; x: number; y: number; z: number; }
function parsePDB(text: string): PDBAtom[] {
  const atoms: PDBAtom[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('ATOM') && !line.startsWith('HETATM')) continue;
    const x = parseFloat(line.slice(30, 38)), y = parseFloat(line.slice(38, 46)), z = parseFloat(line.slice(46, 54));
    if (isNaN(x) || isNaN(y) || isNaN(z)) continue;
    atoms.push({ serial: parseInt(line.slice(6, 11)) || 0, name: line.slice(12, 16).trim(), resName: line.slice(17, 20).trim(), chain: line.slice(21, 22).trim(), resSeq: parseInt(line.slice(22, 26)) || 0, x, y, z });
  }
  return atoms;
}
type DisplayMode = 'backbone' | 'ribbon' | 'surface' | 'stick';
type ColorMode = 'chain' | 'residue' | 'element';


// ════════════════════════════════════════════════════════════════════════
//  3D MOLECULAR VIEWER — WebView + 3Dmol.js
//  Real ribbon/cartoon/surface rendering. Works in Expo Go.
// ════════════════════════════════════════════════════════════════════════

// ─── Build 3Dmol HTML page ────────────────────────────────────────────
function build3DmolHTML(pdbText: string, style: string, colorScheme: string, ligText?: string): string {
  const escapedPDB = pdbText.replace(/`/g, '\\`').replace(/\$/g, '\\$');
  const escapedLig = ligText ? ligText.replace(/`/g, '\\`').replace(/\$/g, '\\$') : '';
  const ligBlock = ligText ? `
    var ligand = viewer.addModel(\`${escapedLig}\`, "sdf");
    viewer.setStyle({model: 1}, {stick: {colorscheme: 'elementColors', radius: 0.15}});
    viewer.addSurface($3Dmol.SurfaceType.VDW, {opacity: 0.7, color: 'yellow'}, {model: 1});
  ` : '';
  const styleBlock = style === 'cartoon'
    ? `viewer.setStyle({}, {cartoon: {color: '${colorScheme}'}});`
    : style === 'surface'
      ? `viewer.setStyle({}, {cartoon: {color: '${colorScheme}', opacity: 0.4}}); viewer.addSurface($3Dmol.SurfaceType.MS, {opacity: 0.85, colorscheme: '${colorScheme}'});`
      : style === 'stick'
        ? `viewer.setStyle({}, {stick: {colorscheme: '${colorScheme}', radius: 0.1}});`
        : `viewer.setStyle({}, {line: {colorscheme: '${colorScheme}'}});`;

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { background:#020b12; overflow:hidden; width:100vw; height:100vh; }
  #viewer { width:100%; height:100%; position:relative; }
  #loading { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%);
    color:#00e5c0; font-family:monospace; font-size:14px; text-align:center; }
  #info { position:absolute; bottom:6px; right:8px; color:#3a7a6a;
    font-size:10px; font-family:monospace; pointer-events:none; }
</style>
</head>
<body>
<div id="viewer"><div id="loading">Loading 3D structure…</div></div>
<div id="info">Drag to rotate • Scroll to zoom • Right-drag to pan</div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js" integrity="sha384-TxfnTy2TY3ms7kc3hVNjePx2ekn5oouyllBzqjsaZMmtran9oNs+yTKd0TY+x0eY" crossorigin="anonymous"></script>
<script>
window.onload = function() {
  try {
    var config = {backgroundColor: '#020b12'};
    var viewer = $3Dmol.createViewer('viewer', config);
    var pdbData = \`${escapedPDB}\`;
    viewer.addModel(pdbData, "pdb");
    ${styleBlock}
    ${ligBlock}
    viewer.zoomTo();
    viewer.render();
    document.getElementById('loading').style.display = 'none';
  } catch(e) {
    document.getElementById('loading').innerHTML = 'Error: ' + e.message;
  }
};
</script>
</body>
</html>`;
}

function summarizePDB(text: string): {
  chains: number; residues: number; atoms: number; waters: number; models: number; hetatmOnly: boolean;
} {
  const WATER_RES = new Set(['HOH', 'WAT', 'DOD']);
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let models = 0;
  let inFirstModel = true;
  const atomChains = new Set<string>();
  const hetChains = new Set<string>();
  const proteinResidues = new Set<string>();
  let atomCount = 0;
  let proteinAtomCount = 0;
  let waters = 0;
  for (const line of lines) {
    if (line.startsWith('MODEL')) { models++; continue; }
    if (line.startsWith('ENDMDL')) { inFirstModel = false; continue; }
    if (!inFirstModel) continue;
    const isAtom = line.startsWith('ATOM  ') || line.startsWith('ATOM\t');
    const isHet = line.startsWith('HETATM');
    if (!isAtom && !isHet) continue;
    const x = parseFloat(line.slice(30, 38));
    const y = parseFloat(line.slice(38, 46));
    const z = parseFloat(line.slice(46, 54));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const altLoc = line[16];
    if (altLoc && altLoc !== ' ' && altLoc !== 'A') continue;
    const resName = line.slice(17, 20).trim().toUpperCase();
    const chain = (line[21] || ' ').trim() || '_';
    const resSeq = line.slice(22, 26).trim();
    const iCode = (line[26] || '').trim();
    if (WATER_RES.has(resName)) { waters++; continue; }
    atomCount++;
    if (isAtom) {
      proteinAtomCount++;
      atomChains.add(chain);
      if (resSeq) proteinResidues.add(`${chain}:${resSeq}${iCode}:${resName}`);
    } else {
      hetChains.add(chain);
    }
  }
  const chains = atomChains.size > 0 ? atomChains.size : hetChains.size;
  return {
    chains,
    residues: proteinResidues.size,
    atoms: atomCount,
    waters,
    models: Math.max(models, atomCount > 0 ? 1 : 0),
    hetatmOnly: atomCount > 0 && proteinAtomCount === 0,
  };
}

// ─── PDB TAB ─────────────────────────────────────────────────────────────────
function PDBTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [pdbText, setPdbText] = useState('');
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [style, setStyle] = useState<'cartoon' | 'surface' | 'stick' | 'line'>('cartoon');
  const [colorScheme, setColorScheme] = useState('spectrum');
  const [info, setInfo] = useState<{ chains: number; residues: number; atoms: number; waters: number; models: number; hetatmOnly: boolean } | null>(null);

  const pickPDB = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      setLoading(true);
      const text = await readFileAsText(res.assets[0].uri);
      const summary = summarizePDB(text);
      if (summary.atoms === 0) { showAlert('Error', 'No valid ATOM/HETATM coordinates found.'); setLoading(false); return; }
      setPdbText(text);
      setFileName(res.assets[0].name);
      setInfo(summary);
      publishToolContext('pdb', {
        status: 'ready',
        data: {
          kind: 'generic',
          summary: {
            headline: `${res.assets[0].name} · ${summary.chains} chain${summary.chains === 1 ? '' : 's'} · ${summary.residues} res`,
            fileName: res.assets[0].name,
            chains: summary.chains,
            residues: summary.residues,
            atoms: summary.atoms,
            waters: summary.waters,
            models: summary.models,
            hetatmOnly: summary.hetatmOnly,
          },
          warnings: [],
          activeError: null,
        },
      });
      setLoading(false);
    } catch { showAlert('Error', 'Could not read PDB file.'); setLoading(false); }
  };

  const styleOptions: { key: 'cartoon' | 'surface' | 'stick' | 'line'; label: string }[] = [
    { key: 'cartoon', label: 'Ribbon' },
    { key: 'surface', label: 'Surface' },
    { key: 'stick', label: 'Stick' },
    { key: 'line', label: 'Wire' },
  ];
  const colorOptions = [
    { key: 'spectrum', label: 'Rainbow' },
    { key: 'chainHetatm', label: 'By Chain' },
    { key: 'ssJmol', label: 'Secondary' },
    { key: 'elementColors', label: 'Element' },
  ];

  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <Card>
        <Pill label="3D PDB VIEWER · VISUALIZATION" />
        <Text style={styles.cardTitle}>Protein Structure Viewer</Text>
        <Text style={styles.cardDesc}>
          3D molecular visualization powered by 3Dmol.js (renders first model; does not compute biophysical energy properties).
          Upload any .pdb file from RCSB Protein Data Bank.
        </Text>
        <TouchableOpacity testID="pdb-upload-button" style={styles.uploadBox} onPress={pickPDB} activeOpacity={0.8}>
          {loading
            ? <ActivityIndicator color={C.accent} size="large" />
            : <>
              <View style={styles.uploadIconBox}><LucideIcon name='microscope' size={22} color={C.accent} /></View>
              <Text style={styles.uploadText}>{fileName || 'Tap to upload .pdb file'}</Text>
              <Text style={styles.uploadSub}>RCSB Protein Data Bank format</Text>
            </>
          }
        </TouchableOpacity>
      </Card>

      {info && (
        <Card testID="pdb-info-result">
          <Text style={styles.resultTitle}>Structure Info (Model 1)</Text>
          <View style={styles.statsRow}>
            <StatCard label="Chains" value={String(info.chains)} color={C.accent} />
            <StatCard label="Protein Res" value={info.residues.toLocaleString()} color={C.purple} />
            <StatCard label="Atoms" value={info.atoms.toLocaleString()} color={C.gold} />
          </View>
          {(info.waters > 0 || info.models > 1 || info.hetatmOnly) && (
            <Text style={styles.tmNote}>
              {info.waters > 0 ? `${info.waters} water atoms excluded from residue count` : ''}
              {info.models > 1 ? `${info.waters > 0 ? ' · ' : ''}${info.models} models detected (displaying Model 1)` : ''}
              {info.hetatmOnly ? `${info.waters > 0 || info.models > 1 ? ' · ' : ''}HETATM-only structure` : ''}
            </Text>
          )}
        </Card>
      )}

      {pdbText ? (
        <Card testID="pdb-viewer-card">
          <Text style={styles.inputLabel}>DISPLAY STYLE</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {styleOptions.map(o => (
                <TouchableOpacity key={o.key}
                  testID={`pdb-style-${o.key}`}
                  style={[styles.modeBtn, { flex: 0, paddingHorizontal: 14 }, style === o.key && styles.modeBtnActive]}
                  onPress={() => setStyle(o.key)} activeOpacity={0.8}>
                  <Text style={[styles.modeBtnText, style === o.key && { color: C.onAccent }]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <Text style={styles.inputLabel}>COLOR SCHEME</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {colorOptions.map(o => (
                <TouchableOpacity key={o.key}
                  testID={`pdb-color-${o.key}`}
                  style={[styles.modeBtn, { flex: 0, paddingHorizontal: 14 }, colorScheme === o.key && { backgroundColor: C.gold, borderColor: C.gold }]}
                  onPress={() => setColorScheme(o.key)} activeOpacity={0.8}>
                  <Text style={[styles.modeBtnText, colorScheme === o.key && { color: C.onAccent }]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <View style={styles.webviewContainer}>
            <PlatformWebView
              key={`${fileName}-${pdbText.length}-${style}-${colorScheme}`}
              html={build3DmolHTML(pdbText, style, colorScheme)}
              style={styles.webview}
              loadingText="Loading 3D renderer…"
            />
          </View>
          <View style={styles.webviewHint}>
            <Text style={styles.webviewHintTxt}>Drag to rotate · Scroll to zoom · Two-finger pan</Text>
          </View>
        </Card>
      ) : !loading && (
        <Card>
          <Text style={[styles.cardTitle, { fontSize: 15 }]}>How it works</Text>
          {[
            'Ribbon/cartoon rendering via 3Dmol.js',
            'Molecular surface with transparency',
            'Stick & wireframe modes',
            'Rainbow, chain, secondary structure, and element colouring',
            'Drag to rotate · Scroll to zoom · Right-drag to pan',
            'Download PDB structures from rcsb.org',
          ].map((t, i) => <Text key={i} style={{ color: C.text, fontSize: 13, marginBottom: 8 }}>{t}</Text>)}
          <View style={[styles.monoBox, { marginTop: 8 }]}>
            <Text style={[styles.monoLabel, { color: C.accent }]}>GET FREE PDB FILES</Text>
            <Text style={{ color: C.text, fontSize: 12 }}>rcsb.org → search any protein → Download Format → PDB</Text>
          </View>
        </Card>
      )}
    </ScrollView>
  );
}

// ─── MUTANT VIEWER TAB ────────────────────────────────────────────────────────
const AA_CODES_MAP: Record<string, string> = {
  ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C', GLN: 'Q', GLU: 'E',
  GLY: 'G', HIS: 'H', ILE: 'I', LEU: 'L', LYS: 'K', MET: 'M', PHE: 'F',
  PRO: 'P', SER: 'S', THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V',
};
interface MutRes { chain: string; resSeq: number; icode: string; resName: string; }

function parsePDBResidues(pdbText: string): MutRes[] {
  const cleanText = pdbText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = cleanText.split('\n');

  const residues: MutRes[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    // Only read standard protein atom records.
    if (!line.startsWith('ATOM  ') && !line.startsWith('ATOM\t')) {
      continue;
    }

    // Keep the alpha-carbon atom for each residue.
    const atomName = line.slice(12, 16).trim();
    const altLoc = line[16];

    if (atomName !== 'CA') continue;
    if (altLoc && altLoc !== ' ' && altLoc !== 'A') continue;

    const resName = line.slice(17, 20).trim().toUpperCase();
    const chain = (line[21] || ' ').trim();
    const resSeq = Number.parseInt(line.slice(22, 26).trim(), 10);
    const icode = (line[26] || '').trim();

    // Ignore non-standard residues and invalid residue numbers.
    if (!AA_CODES_MAP[resName]) continue;
    if (!Number.isFinite(resSeq)) continue;

    const key = `${chain}:${resSeq}${icode}:${resName}`;

    if (seen.has(key)) continue;
    seen.add(key);

    residues.push({
      chain,
      resSeq,
      icode,
      resName,
    });
  }

  return residues;
}

const AA_POLARITY: Record<string, string> = {
  GLY: 'Nonpolar', ALA: 'Nonpolar', VAL: 'Nonpolar', LEU: 'Nonpolar', ILE: 'Nonpolar',
  PRO: 'Nonpolar', PHE: 'Nonpolar', TRP: 'Nonpolar', MET: 'Nonpolar',
  SER: 'Polar', THR: 'Polar', CYS: 'Polar', TYR: 'Polar', ASN: 'Polar', GLN: 'Polar',
  ASP: 'Neg. Charged', GLU: 'Neg. Charged', LYS: 'Pos. Charged', ARG: 'Pos. Charged', HIS: 'Pos. Charged',
};
function getPolarityChange(fromAA: string, toAA: string): { changed: boolean; label: string } {
  const f = AA_POLARITY[fromAA] ?? 'Unknown';
  const t = AA_POLARITY[toAA] ?? 'Unknown';
  return f === t ? { changed: false, label: `Same (${f})` } : { changed: true, label: `${f} → ${t}` };
}

function MutantViewerTab() {
  const { user, signOut } = useAuth();
  const { publishToolContext } = useBioAnalyzerContext();
  const [pdbText, setPdbText] = useState('');
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [residues, setResidues] = useState<MutRes[]>([]);
  const [selectedRes, setSelectedRes] = useState<MutRes | null>(null);
  const [targetAA, setTargetAA] = useState('ALA');
  const [running, setRunning] = useState(false);
  const [mutError, setMutError] = useState<{ message: string; isAuth: boolean } | null>(null);
  const [mutResult, setMutResult] = useState<MutateStructureResponse | null>(null);
  const [viewMode, setViewMode] = useState<'mutant' | 'wt'>('mutant');
  const [activeFrameIdx, setActiveFrameIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sliderWidth, setSliderWidth] = useState(0);
  const [showBackendDetails, setShowBackendDetails] = useState(false);
  const [timeline, setTimeline] = useState<MutationTimelineStage[]>(() => createInitialTimeline());
  const [savedHistory, setSavedHistory] = useState<PersistedMutationRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const loadHistory = async (page: number = 0, append: boolean = false) => {
    if (!user?.id) {
      setSavedHistory([]);
      setHistoryTotal(0);
      setHistoryHasMore(false);
      return;
    }
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetchMutationHistoryPage(page, DEFAULT_HISTORY_PAGE_SIZE);
      setSavedHistory(prev => {
        if (!append) return res.rows;
        const seen = new Set(prev.map(r => r.id));
        return [...prev, ...res.rows.filter(r => !seen.has(r.id))];
      });
      setHistoryPage(page);
      setHistoryTotal(res.totalCount);
      setHistoryHasMore(res.hasMore);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Could not load saved mutation history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory(0, false);
  }, [user?.id]);

  const reopenSavedMutation = async (row: PersistedMutationRow) => {
    if (running || reopeningId) return;
    setReopeningId(row.id);
    setHistoryError(null);
    setMutError(null);
    try {
      const restored = await loadSavedMutationResult(row);
      const seq = buildStructuralAnimationSequence(restored);
      setMutResult(restored);
      setFileName(row.structure_name);
      setIsPlaying(false);
      setActiveFrameIdx(seq.frames.length - 1);
      setViewMode('mutant');
      setTimeline(prev => markMutationRequestSucceeded(prev, restored));
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Could not download saved structural files for this mutation.'
      );
    } finally {
      setReopeningId(null);
    }
  };

  const deleteHistoryEntry = async (row: PersistedMutationRow) => {
    if (deletingId) return;
    setDeletingId(row.id);
    setHistoryError(null);
    try {
      await deleteSavedMutationRecord(row);
      setSavedHistory(prev => prev.filter(r => r.id !== row.id));
      setHistoryTotal(prev => Math.max(0, prev - 1));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Could not delete mutation record.');
    } finally {
      setDeletingId(null);
    }
  };

  const animSeq = mutResult ? buildStructuralAnimationSequence(mutResult) : null;
  const totalFrames = animSeq ? animSeq.frames.length : 0;
  const safeFrameIdx = animSeq ? clampFrameIndex(activeFrameIdx, totalFrames) : 0;
  const currentFrame = animSeq ? animSeq.frames[safeFrameIdx] : null;

  useEffect(() => {
    if (!isPlaying || totalFrames <= 1) return;
    const timer = setInterval(() => {
      setActiveFrameIdx(prev => {
        const { nextIndex, shouldContinue } = getNextPlaybackFrame(prev, totalFrames);
        if (!shouldContinue) {
          setIsPlaying(false);
        }
        setViewMode(nextIndex === 0 ? 'wt' : 'mutant');
        return nextIndex;
      });
    }, 950);
    return () => clearInterval(timer);
  }, [isPlaying, totalFrames]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const pickPDB = async () => {
    if (runningRef.current) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['*/*'],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.[0]) return;

      setLoading(true);

      const fileText = await readFileAsText(result.assets[0].uri);

      // Preserve original PDB content while normalizing line endings/BOM for residue parsing.
      const normalizedPDB = fileText
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');

      const parsedResidues = parsePDBResidues(normalizedPDB);

      if (parsedResidues.length === 0) {
        setTimeline(markStructureValidationFailed(
          result.assets[0].name,
          'No standard amino-acid CA atoms found in PDB format.'
        ));
        showAlert(
          'No protein residues found',
          'This file does not appear to contain standard amino-acid CA atoms in PDB format. Please try another protein PDB file.'
        );
        setLoading(false);
        return;
      }

      setPdbText(fileText);
      setFileName(result.assets[0].name);
      setResidues(parsedResidues);
      setSelectedRes(parsedResidues[0]);
      const firstTarget = Object.keys(AA_CODES_MAP).find(
        aa => aa !== parsedResidues[0].resName
      );
      const nextTarget = firstTarget || 'ALA';
      setTargetAA(nextTarget);
      setMutResult(null);
      setMutError(null);
      setViewMode('mutant');
      const uploadedTimeline = markStructureUploaded(result.assets[0].name, parsedResidues.length);
      setTimeline(markParamsSelected(
        uploadedTimeline,
        `Chain ${parsedResidues[0].chain || '—'} · ${parsedResidues[0].resName}${parsedResidues[0].resSeq}${parsedResidues[0].icode} → ${nextTarget}`
      ));
      setLoading(false);
    } catch (error) {
      console.error('PDB loading error:', error);
      showAlert(
        'File error',
        'Could not read this PDB file. Please check the file and try again.'
      );
      setLoading(false);
    }
  };

  const runMutation = async () => {
    if (runningRef.current || !pdbText || !selectedRes) return;
    if (!selectedRes.chain) {
      const msg = 'Selected residue has no PDB chain ID. Upload a PDB with explicit chain identifiers.';
      setMutError({ message: msg, isAuth: false });
      setTimeline(prev => markMutationRequestFailed(prev, 'validation', msg));
      if (user?.id) {
        saveUnsuccessfulMutationToSupabase(
          user.id,
          fileName,
          {
            chain_id: '',
            residue_number: selectedRes.resSeq,
            insertion_code: selectedRes.icode,
            expected_wild_type: selectedRes.resName,
            target_amino_acid: targetAA,
          },
          'failed',
          msg,
          'validation'
        ).then(saved => {
          setSavedHistory(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
          setHistoryTotal(prev => prev + 1);
        }).catch(() => {});
      }
      return;
    }

    const reqPayload = {
      pdb_text: pdbText,
      chain_id: selectedRes.chain,
      residue_number: selectedRes.resSeq,
      insertion_code: selectedRes.icode,
      expected_wild_type: selectedRes.resName,
      target_amino_acid: targetAA,
    };
    const paramSummary = `Chain ${selectedRes.chain} · ${selectedRes.resName}${selectedRes.resSeq}${selectedRes.icode} → ${targetAA}`;

    runningRef.current = true;
    setRunning(true);
    setMutError(null);
    setPersistenceNotice(null);
    setTimeline(prev => markMutationRequestStarted(prev, paramSummary));
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await requestStructuralMutation(reqPayload, { signal: controller.signal });
      const seq = buildStructuralAnimationSequence(res);
      setMutResult(res);
      setIsPlaying(false);
      setActiveFrameIdx(seq.frames.length - 1);
      setViewMode('mutant');
      setTimeline(prev => markMutationRequestSucceeded(prev, res));
      if (user?.id) {
        try {
          const saved = await saveCompletedMutationToSupabase(user.id, fileName, res);
          setSavedHistory(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
          setHistoryTotal(prev => prev + 1);
        } catch (saveErr) {
          setPersistenceNotice(
            saveErr instanceof Error
              ? `Mutation completed, but could not save to cloud history: ${saveErr.message}`
              : 'Mutation completed, but could not save to cloud history.'
          );
        }
      }
    } catch (err) {
      if (err instanceof MutationApiError) {
        if (err.kind === 'cancelled') {
          setTimeline(prev => markMutationRequestCancelled(prev));
          if (user?.id) {
            saveUnsuccessfulMutationToSupabase(user.id, fileName, reqPayload, 'cancelled', err.message, 'cancelled')
              .then(saved => {
                setSavedHistory(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
                setHistoryTotal(prev => prev + 1);
              }).catch(() => {});
          }
        } else {
          setMutError({ message: err.message, isAuth: err.kind === 'auth' });
          setTimeline(prev => markMutationRequestFailed(prev, err.kind, err.message));
          if (user?.id && err.kind !== 'auth') {
            saveUnsuccessfulMutationToSupabase(user.id, fileName, reqPayload, 'failed', err.message, err.kind)
              .then(saved => {
                setSavedHistory(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
                setHistoryTotal(prev => prev + 1);
              }).catch(() => {});
          }
        }
      } else {
        const msg = 'Structural mutation modelling is temporarily unavailable. Please try again later.';
        setMutError({ message: msg, isAuth: false });
        setTimeline(prev => markMutationRequestFailed(prev, 'unavailable', msg));
        if (user?.id) {
          saveUnsuccessfulMutationToSupabase(user.id, fileName, reqPayload, 'failed', msg, 'unavailable')
            .then(saved => {
              setSavedHistory(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
              setHistoryTotal(prev => prev + 1);
            }).catch(() => {});
        }
      }
    } finally {
      abortRef.current = null;
      runningRef.current = false;
      setRunning(false);
    }
  };

  const cancelMutation = () => {
    abortRef.current?.abort();
  };

  const AA_OPTIONS = Object.keys(AA_CODES_MAP).filter(aa => aa !== (selectedRes?.resName ?? ''));

  const displayedPDB = mutResult
    ? (viewMode === 'wt' ? mutResult.wild_type_pdb : mutResult.mutant_pdb)
    : pdbText;

  const highlightChain = mutResult ? mutResult.chain_id : (selectedRes?.chain ?? '');
  const highlightResi = mutResult ? mutResult.residue_number : (selectedRes?.resSeq ?? 0);
  const highlightColor = mutResult && viewMode === 'wt' ? '#00e5c0' : '#f9a825';

  function buildMutantHTML(pdbData: string): string {
    const esc = pdbData.replace(/`/g, '\\`').replace(/\$/g, '\\$');
    const styleCode = highlightResi
      ? `viewer.setStyle({}, {cartoon: {color: 'spectrum', opacity: 0.72}});
         viewer.setStyle({chain: '${highlightChain}', resi: ${highlightResi}},
           {stick: {color: '${highlightColor}', radius: 0.3}, sphere: {color: '${highlightColor}', radius: 0.38}});`
      : `viewer.setStyle({}, {cartoon: {color: 'spectrum'}});`;
    return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<style>*{margin:0;padding:0}body{background:#020b12;width:100vw;height:100vh}</style>
</head><body>
<div id="viewer" style="width:100%;height:100%"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js" integrity="sha384-TxfnTy2TY3ms7kc3hVNjePx2ekn5oouyllBzqjsaZMmtran9oNs+yTKd0TY+x0eY" crossorigin="anonymous"></script>
<script>
window.onload=function(){
  var viewer=$3Dmol.createViewer('viewer',{backgroundColor:'#020b12'});
  viewer.addModel(\`${esc}\`,"pdb");
  ${styleCode}
  viewer.zoomTo();viewer.render();
};
</script></body></html>`;
  }

  useEffect(() => {
    if (!fileName && !mutResult && !mutError && !running) return;
    const animSeq = mutResult ? buildStructuralAnimationSequence(mutResult) : null;
    const activeFrame = animSeq && animSeq.frames[activeFrameIdx] ? animSeq.frames[activeFrameIdx] : null;
    const completedStages = timeline.filter(s => s.status === 'completed').length;
    const failedStageObj = timeline.find(s => s.status === 'failed');
    const execStatus = running
      ? 'running'
      : mutError
        ? 'error'
        : mutResult
          ? 'completed'
          : 'idle';

    publishToolContext('mutant', {
      status: running ? 'running' : mutError ? 'error' : mutResult ? 'ready' : 'idle',
      analysisId: mutResult?.mutation_id ?? null,
      data: {
        kind: 'mutant',
        mutationId: mutResult?.mutation_id ?? null,
        structureName: fileName || null,
        selection: {
          chainId: mutResult?.chain_id ?? selectedRes?.chain ?? null,
          residueNumber: mutResult?.residue_number ?? selectedRes?.resSeq ?? null,
          insertionCode: mutResult?.insertion_code ?? selectedRes?.icode ?? '',
          wildType: mutResult?.wild_type_residue ?? selectedRes?.resName ?? null,
          targetAminoAcid: mutResult?.mutant_residue ?? (selectedRes ? targetAA : null),
        },
        executionStatus: execStatus,
        metrics: mutResult
          ? {
              localBackboneRmsdA: mutResult.local_backbone_rmsd_angstrom,
              localHeavyAtomRmsdA: mutResult.local_heavy_atom_rmsd_angstrom,
              distantBackboneRmsdA: mutResult.distant_backbone.mutant_rmsd_angstrom,
              distantBackboneMaxDispA: mutResult.distant_backbone.mutant_max_disp_angstrom,
              shellRadiusA: mutResult.protocol.local_shell_radius_angstrom,
              neighborCount: mutResult.neighbor_counts.mutant,
              wtClashesBefore: mutResult.clashes.wild_type_before,
              wtClashesAfter: mutResult.clashes.wild_type_after,
              mutantClashesBefore: mutResult.clashes.mutant_before,
              mutantClashesAfter: mutResult.clashes.mutant_after,
              missingAtomsAdded: mutResult.missing_atoms_and_residues.mutant_missing_atoms,
              missingResiduesDetected: mutResult.missing_atoms_and_residues.mutant_missing_residues,
            }
          : null,
        protocol: mutResult
          ? {
              engine: 'PDBFixer + OpenMM',
              forceField: mutResult.protocol.force_field_files.join(' + '),
              solventModel: mutResult.protocol.solvent_model,
              platform: mutResult.protocol.platform,
              runtimeSeconds: mutResult.runtime_seconds,
            }
          : null,
        animation: {
          activeFrameIndex: activeFrameIdx,
          totalFrames: animSeq ? animSeq.frames.length : 0,
          activeFrameLabel: activeFrame?.label ?? null,
          viewMode,
          isEndpointOnly: animSeq ? !animSeq.hasRealIntermediates : false,
          protocolNote: mutResult?.animation_protocol_note ?? null,
        },
        timelineSummary: {
          completedStages,
          totalStages: timeline.length,
          failedStage: failedStageObj?.label ?? null,
        },
        savedHistoryCount: historyTotal,
        activeError: mutError?.message ?? null,
        scientificNote: MUTANT_SCIENTIFIC_GUARDRAIL,
      },
    });
  }, [
    fileName,
    selectedRes,
    targetAA,
    running,
    mutError,
    mutResult,
    viewMode,
    activeFrameIdx,
    timeline,
    historyTotal,
    publishToolContext,
  ]);

  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <Card>
        <Pill label="PDB MUTANT VIEWER · OPENMM BACKEND" />
        <Text style={styles.cardTitle}>Structural Mutation Modelling</Text>
        <Text style={styles.cardDesc}>
          Upload a protein PDB (≤500 standard residues), pick a residue and target amino acid, and run server-side PDBFixer + OpenMM (CPU) side-chain reconstruction and restrained local minimization.
        </Text>
        <TouchableOpacity testID="mutant-upload-button" style={styles.uploadBox} onPress={pickPDB} activeOpacity={0.8} disabled={running}>
          {loading ? <ActivityIndicator color={C.accent} size="large" /> : <>
            <View style={styles.uploadIconBox}><LucideIcon name='microscope' size={22} color={C.accent} /></View>
            <Text style={styles.uploadText}>{fileName || 'Tap to upload .pdb file'}</Text>
            <Text style={styles.uploadSub}>Protein Data Bank format (max 500 residues)</Text>
          </>}
        </TouchableOpacity>
      </Card>

      {residues.length > 0 && (
        <Card>
          <Text style={styles.sectionTitle}>SELECT RESIDUE TO MUTATE</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {residues.map((r, i) => {
                const active = selectedRes?.chain === r.chain && selectedRes?.resSeq === r.resSeq && selectedRes?.icode === r.icode;
                return (
                  <TouchableOpacity key={`${r.chain}-${r.resSeq}-${r.icode}-${i}`} testID={`mutant-residue-${(r.chain || 'none').toLowerCase()}-${r.resSeq}${(r.icode || '').toLowerCase()}`} activeOpacity={0.8} disabled={running}
                    style={[styles.resBadge, active && { backgroundColor: C.accent, borderColor: C.accent }]}
                    onPress={() => {
                      setSelectedRes(r);
                      let nextTarget = targetAA;
                      if (r.resName === targetAA) {
                        const alt = Object.keys(AA_CODES_MAP).find(aa => aa !== r.resName);
                        if (alt) {
                          setTargetAA(alt);
                          nextTarget = alt;
                        }
                      }
                      setMutResult(null);
                      setMutError(null);
                      setTimeline(prev => markParamsSelected(
                        prev,
                        `Chain ${r.chain || '—'} · ${r.resName}${r.resSeq}${r.icode} → ${nextTarget}`
                      ));
                    }}>
                    <Text style={[styles.resBadgeTop, active && { color: C.onAccent }]}>{r.resName}</Text>
                    <Text style={[styles.resBadgeBot, active && { color: C.onAccent }]}>{r.chain}{r.resSeq}{r.icode}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          {selectedRes && <>
            <Text style={[styles.sectionTitle, { marginTop: 16 }]}>MUTATE TO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {AA_OPTIONS.map(aa => (
                  <TouchableOpacity key={aa} testID={`mutant-target-aa-${aa.toLowerCase()}`} activeOpacity={0.8} disabled={running}
                    style={[styles.resBadge, targetAA === aa && { backgroundColor: C.gold, borderColor: C.gold }]}
                    onPress={() => {
                      setTargetAA(aa);
                      setMutResult(null);
                      setMutError(null);
                      if (selectedRes) {
                        setTimeline(prev => markParamsSelected(
                          prev,
                          `Chain ${selectedRes.chain || '—'} · ${selectedRes.resName}${selectedRes.resSeq}${selectedRes.icode} → ${aa}`
                        ));
                      }
                    }}>
                    <Text style={[styles.resBadgeTop, targetAA === aa && { color: C.onAccent }]}>{aa}</Text>
                    <Text style={[styles.resBadgeBot, targetAA === aa && { color: C.onAccent }]}>{AA_CODES_MAP[aa]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>SELECTED MUTATION</Text>
              <Text style={styles.infoValue}>{selectedRes.resName}{selectedRes.resSeq}{selectedRes.icode} → {targetAA}</Text>
              <Text style={styles.infoSub}>
                Chain {selectedRes.chain || '—'} · Position {selectedRes.resSeq}{selectedRes.icode} · Polarity: {getPolarityChange(selectedRes.resName, targetAA).label}
              </Text>
            </View>
            <View style={styles.btnRow}>
              <TouchableOpacity
                testID="mutant-run-button"
                style={[styles.btnPrimary, running && { opacity: 0.55 }]}
                onPress={runMutation}
                disabled={running}
                activeOpacity={0.8}
              >
                <Text style={styles.btnPrimaryText}>{running ? 'Running Modelling…' : 'Run Structural Mutation'}</Text>
              </TouchableOpacity>
              {running && (
                <TouchableOpacity testID="mutant-cancel-button" style={styles.btnSecondary} onPress={cancelMutation} activeOpacity={0.8}>
                  <Text style={styles.btnSecondaryText}>Cancel</Text>
                </TouchableOpacity>
              )}
            </View>
            {running && (
              <View style={[styles.monoBox, { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                <ActivityIndicator color={C.accent} size="small" />
                <Text style={{ color: C.text, fontSize: 12, flex: 1 }}>
                  Rebuilding side chain and running restrained local OpenMM minimization on CPU (typically ~35–50 seconds for small proteins)…
                </Text>
              </View>
            )}
            {mutError && (
              <View testID="mutant-error" style={[styles.noticeBox, { marginTop: 12 }]}>
                <Text style={styles.noticeTxt}>⚠ {mutError.message}</Text>
                {mutError.isAuth && (
                  <TouchableOpacity
                    style={[styles.btnSecondary, { marginTop: 8, paddingVertical: 8, alignSelf: 'flex-start' }]}
                    onPress={() => signOut()}
                  >
                    <Text style={styles.btnSecondaryText}>Sign out to re-authenticate</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </>}
        </Card>
      )}

      {displayedPDB ? (
        <Card testID="mutant-viewer-card">
          <View style={styles.resultHeader}>
            <Text style={styles.sectionTitle}>
              {mutResult && currentFrame
                ? `3D STRUCTURAL ANIMATION · ${animSeq!.mutationTransitionLabel}`
                : 'UPLOADED WILD-TYPE PREVIEW'}
            </Text>
            {mutResult && currentFrame && (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: currentFrame.stage === 'wild_type' ? C.accentDim : 'rgba(249,168,37,0.15)',
                    borderColor: currentFrame.stage === 'wild_type' ? C.accent : C.gold,
                  },
                ]}
              >
                <Text style={[styles.badgeText, { color: currentFrame.stage === 'wild_type' ? C.accent : C.gold }]}>
                  {currentFrame.residue_name}{mutResult.residue_number}{mutResult.insertion_code}
                </Text>
              </View>
            )}
          </View>

          {mutResult && animSeq && (
            <View style={[styles.btnRow, { marginTop: 0, marginBottom: 10 }]}>
              <TouchableOpacity
                testID="mutant-toggle-wt"
                style={[styles.modeBtn, safeFrameIdx === 0 && styles.modeBtnActive]}
                onPress={() => {
                  setIsPlaying(false);
                  setActiveFrameIdx(0);
                  setViewMode('wt');
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeBtnText, safeFrameIdx === 0 && { color: C.onAccent }]}>
                  Wild-Type ({mutResult.wild_type_residue}{mutResult.residue_number}{mutResult.insertion_code})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="mutant-toggle-mutant"
                style={[
                  styles.modeBtn,
                  safeFrameIdx === totalFrames - 1 && { backgroundColor: C.gold, borderColor: C.gold },
                ]}
                onPress={() => {
                  setIsPlaying(false);
                  setActiveFrameIdx(totalFrames - 1);
                  setViewMode('mutant');
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeBtnText, safeFrameIdx === totalFrames - 1 && { color: C.onAccent }]}>
                  Mutant ({mutResult.mutant_residue}{mutResult.residue_number}{mutResult.insertion_code})
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.webviewContainer}>
            {mutResult && animSeq ? (
              <PlatformWebView
                key={`anim-${mutResult.mutation_id}`}
                html={buildMultiFrameMutantHTML(
                  animSeq.frames,
                  mutResult.chain_id,
                  mutResult.residue_number,
                  animSeq.mutationTransitionLabel,
                  totalFrames - 1
                )}
                frameCommand={safeFrameIdx}
                style={styles.webview}
                loadingText="Loading 3D mutation animation…"
              />
            ) : (
              <PlatformWebView
                key={`preview-${fileName}-${pdbText.length}-${highlightChain}-${highlightResi}`}
                html={buildMutantHTML(displayedPDB)}
                style={styles.webview}
                loadingText="Loading 3D structure…"
              />
            )}
          </View>

          {mutResult && animSeq && currentFrame && (
            <View style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={styles.sectionTitle}>
                  STRUCTURAL TRANSITION TIMELINE · FRAME {safeFrameIdx + 1}/{totalFrames}
                </Text>
                <Text style={{ color: C.muted, fontSize: 11 }}>
                  Clashes: {currentFrame.local_clashes}
                </Text>
              </View>

              {/* Interactive horizontal timeline scrubber (Web + Android touch/mouse compatible) */}
              <View
                onLayout={e => setSliderWidth(e.nativeEvent.layout.width)}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={e => {
                  if (sliderWidth <= 0) return;
                  setIsPlaying(false);
                  const idx = computeFrameIndexFromRatio(e.nativeEvent.locationX / sliderWidth, totalFrames);
                  setActiveFrameIdx(idx);
                  setViewMode(idx === 0 ? 'wt' : 'mutant');
                }}
                onResponderMove={e => {
                  if (sliderWidth <= 0) return;
                  const idx = computeFrameIndexFromRatio(e.nativeEvent.locationX / sliderWidth, totalFrames);
                  setActiveFrameIdx(idx);
                  setViewMode(idx === 0 ? 'wt' : 'mutant');
                }}
                style={{
                  height: 36,
                  justifyContent: 'center',
                  marginVertical: 4,
                  position: 'relative',
                }}
              >
                <View style={{ height: 6, borderRadius: 3, backgroundColor: '#0e3a55', overflow: 'hidden' }}>
                  <View
                    style={{
                      height: '100%',
                      width: `${totalFrames > 1 ? (safeFrameIdx / (totalFrames - 1)) * 100 : 100}%`,
                      backgroundColor: safeFrameIdx === 0 ? C.accent : C.gold,
                    }}
                  />
                </View>
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  {animSeq.frames.map((fr, idx) => {
                    const isActive = idx === safeFrameIdx;
                    const isWT = fr.stage === 'wild_type';
                    return (
                      <TouchableOpacity
                        key={`${fr.stage}-${idx}`}
                        onPress={() => {
                          setIsPlaying(false);
                          setActiveFrameIdx(idx);
                          setViewMode(idx === 0 ? 'wt' : 'mutant');
                        }}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        style={{
                          width: isActive ? 18 : 12,
                          height: isActive ? 18 : 12,
                          borderRadius: 9,
                          backgroundColor: isActive ? (isWT ? C.accent : C.gold) : '#071825',
                          borderWidth: 2,
                          borderColor: isWT ? C.accent : C.gold,
                        }}
                      />
                    );
                  })}
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
                <Text style={{ color: C.accent, fontSize: 10, fontWeight: '700' }}>
                  WT ({mutResult.wild_type_residue}{mutResult.residue_number}{mutResult.insertion_code})
                </Text>
                <Text style={{ color: C.muted, fontSize: 10 }}>
                  {animSeq.hasRealIntermediates ? 'OpenMM Relaxation Steps' : 'Endpoint Comparison'}
                </Text>
                <Text style={{ color: C.gold, fontSize: 10, fontWeight: '700' }}>
                  Mutant ({mutResult.mutant_residue}{mutResult.residue_number}{mutResult.insertion_code})
                </Text>
              </View>

              {/* Playback Controls: Play / Pause, Reset, Prev, Next */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <TouchableOpacity
                  testID="mutant-anim-play-button"
                  style={[styles.btnPrimary, { paddingVertical: 10, flex: 1.4 }]}
                  onPress={() => {
                    if (isPlaying) {
                      setIsPlaying(false);
                    } else {
                      if (safeFrameIdx >= totalFrames - 1) {
                        setActiveFrameIdx(0);
                        setViewMode('wt');
                      }
                      setIsPlaying(true);
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.btnPrimaryText}>{isPlaying ? '⏸ Pause' : '▶ Play'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="mutant-anim-reset-button"
                  style={[styles.btnSecondary, { paddingVertical: 10, paddingHorizontal: 14 }]}
                  onPress={() => {
                    setIsPlaying(false);
                    setActiveFrameIdx(0);
                    setViewMode('wt');
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.btnSecondaryText}>⏮ Reset</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="mutant-anim-prev-button"
                  style={[styles.btnSecondary, { paddingVertical: 10, paddingHorizontal: 12, opacity: safeFrameIdx === 0 ? 0.45 : 1 }]}
                  disabled={safeFrameIdx === 0}
                  onPress={() => {
                    setIsPlaying(false);
                    const next = clampFrameIndex(safeFrameIdx - 1, totalFrames);
                    setActiveFrameIdx(next);
                    setViewMode(next === 0 ? 'wt' : 'mutant');
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.btnSecondaryText}>◀</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="mutant-anim-next-button"
                  style={[styles.btnSecondary, { paddingVertical: 10, paddingHorizontal: 12, opacity: safeFrameIdx >= totalFrames - 1 ? 0.45 : 1 }]}
                  disabled={safeFrameIdx >= totalFrames - 1}
                  onPress={() => {
                    setIsPlaying(false);
                    const next = clampFrameIndex(safeFrameIdx + 1, totalFrames);
                    setActiveFrameIdx(next);
                    setViewMode(next === 0 ? 'wt' : 'mutant');
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.btnSecondaryText}>▶</Text>
                </TouchableOpacity>
              </View>

              {/* Current Frame Details & Honest Scientific Protocol Disclosure */}
              <View style={styles.monoBox}>
                <Text style={{ color: currentFrame.stage === 'wild_type' ? C.accent : C.gold, fontSize: 12, fontWeight: '700', marginBottom: 3 }}>
                  {currentFrame.label}
                </Text>
                <Text style={{ color: C.text, fontSize: 11, marginBottom: 6 }}>
                  {currentFrame.description}
                </Text>
                <Text style={{ color: C.muted, fontSize: 10 }}>
                  {animSeq.protocolNote}
                </Text>
              </View>
            </View>
          )}
        </Card>
      ) : null}

      {mutResult && (
        <Card>
          <View style={styles.resultHeader}>
            <Text style={styles.resultTitle}>Structural Modelling Metrics</Text>
            <View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}>
              <Text style={[styles.badgeText, { color: C.accent }]}>{mutResult.requested_mutation}</Text>
            </View>
          </View>

          <View style={styles.statsRow}>
            <StatCard label="Local Shell" value={`${mutResult.local_shell_residue_count} res`} color={C.accent} />
            <StatCard label="Local BB RMSD" value={`${mutResult.local_backbone_rmsd_angstrom.toFixed(3)} Å`} color={C.purple} />
            <StatCard label="Local Heavy RMSD" value={`${mutResult.local_heavy_atom_rmsd_angstrom.toFixed(3)} Å`} color={C.gold} />
          </View>

          <View style={styles.mwDetail}>
            <View style={styles.mwRow}>
              <Text style={styles.mwCount}>Verified Residues</Text>
              <Text style={styles.mwMass}>{mutResult.wild_type_residue} → {mutResult.mutant_residue} ({mutResult.mutant_residue_heavy_atoms.length} heavy atoms{mutResult.expected_sidechain_present ? ', side chain rebuilt' : ''})</Text>
            </View>
            <View style={styles.mwRow}>
              <Text style={styles.mwCount}>Neighbors ({mutResult.neighbor_counts.radius_angstrom} Å)</Text>
              <Text style={styles.mwMass}>WT: {mutResult.neighbor_counts.wild_type} · Mutant: {mutResult.neighbor_counts.mutant}</Text>
            </View>
            <View style={styles.mwRow}>
              <Text style={styles.mwCount}>Distant BB RMSD / Max</Text>
              <Text style={styles.mwMass}>
                WT {mutResult.distant_backbone.wild_type_rmsd_angstrom.toFixed(3)}/{mutResult.distant_backbone.wild_type_max_disp_angstrom.toFixed(3)} Å · Mut {mutResult.distant_backbone.mutant_rmsd_angstrom.toFixed(3)}/{mutResult.distant_backbone.mutant_max_disp_angstrom.toFixed(3)} Å
              </Text>
            </View>
            <View style={styles.mwRow}>
              <Text style={styles.mwCount}>Steric Clashes (&lt;{mutResult.clashes.cutoff_angstrom} Å)</Text>
              <Text style={styles.mwMass}>
                WT: {mutResult.clashes.wild_type_before}→{mutResult.clashes.wild_type_after} · Mut: {mutResult.clashes.mutant_before}→{mutResult.clashes.mutant_after}
              </Text>
            </View>
            <View style={styles.mwRow}>
              <Text style={styles.mwCount}>Missing Res / Rebuilt Atoms</Text>
              <Text style={styles.mwMass}>
                WT: {mutResult.missing_atoms_and_residues.wild_type_missing_residues}/{mutResult.missing_atoms_and_residues.wild_type_missing_atoms} · Mut: {mutResult.missing_atoms_and_residues.mutant_missing_residues}/{mutResult.missing_atoms_and_residues.mutant_missing_atoms}
              </Text>
            </View>
            <View style={styles.mwRow}>
              <Text style={styles.mwCount}>Protocol &amp; Runtime</Text>
              <Text style={styles.mwMass}>
                {mutResult.protocol.platform} · {mutResult.protocol.force_field_files.join(' + ')} · {mutResult.runtime_seconds.toFixed(1)}s
              </Text>
            </View>
          </View>

          <View style={styles.noticeBox}>
            <Text style={styles.noticeTxt}>
              This tool reconstructs a mutated structure and performs restrained local minimization. Its structural metrics are not predictions of folding stability, ΔΔG, biological function, or pathogenicity.
            </Text>
          </View>
        </Card>
      )}

      {/* ── PERSISTENT MUTATION HISTORY (SUPABASE + PRIVATE STORAGE) ── */}
      <Card>
        <View style={styles.resultHeader}>
          <View>
            <Text style={styles.sectionTitle}>SAVED MUTATION HISTORY</Text>
            <Text style={{ color: C.muted, fontSize: 11 }}>
              {historyTotal} saved run{historyTotal === 1 ? '' : 's'} · Private per-user Supabase storage
            </Text>
          </View>
          <TouchableOpacity
            testID="mutant-history-refresh-button"
            style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12 }]}
            onPress={() => loadHistory(0, false)}
            disabled={historyLoading}
            activeOpacity={0.8}
          >
            <Text style={styles.btnSecondaryText}>{historyLoading ? 'Loading…' : '↻ Refresh'}</Text>
          </TouchableOpacity>
        </View>

        {persistenceNotice && (
          <View style={[styles.noticeBox, { marginBottom: 10 }]}>
            <Text style={styles.noticeTxt}>⚠ {persistenceNotice}</Text>
          </View>
        )}

        {historyError && (
          <View style={[styles.noticeBox, { marginBottom: 10 }]}>
            <Text style={styles.noticeTxt}>⚠ {historyError}</Text>
          </View>
        )}

        {historyLoading && savedHistory.length === 0 ? (
          <View style={[styles.monoBox, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <ActivityIndicator color={C.accent} size="small" />
            <Text style={{ color: C.muted, fontSize: 12 }}>Loading your saved mutation history…</Text>
          </View>
        ) : savedHistory.length === 0 ? (
          <View style={styles.monoBox}>
            <Text style={{ color: C.muted, fontSize: 12 }}>
              No saved mutation runs yet. Completed, failed, and cancelled runs will appear here automatically.
            </Text>
          </View>
        ) : (
          <>
            {savedHistory.map(row => {
              const stColor =
                row.status === 'completed' ? C.accent :
                row.status === 'cancelled' ? C.purple : C.warn;
              const isReopening = reopeningId === row.id;
              const isDeleting = deletingId === row.id;
              return (
                <View key={row.id} style={[styles.monoBox, { marginBottom: 8 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
                    <Text style={{ color: C.text, fontSize: 12, fontWeight: '700', flex: 1 }}>
                      {row.structure_name}{row.structure_identifier ? ` (${row.structure_identifier})` : ''} · {row.chain_id || '—'}:{row.wild_type_residue}{row.residue_number}{row.insertion_code} → {row.target_amino_acid}
                    </Text>
                    <Text style={{ color: stColor, fontSize: 10, fontWeight: '700' }}>
                      {row.status.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={{ color: C.muted, fontSize: 10, marginBottom: 4 }}>
                    ID: {row.id.slice(0, 8)} · {new Date(row.created_at).toLocaleString()}
                    {typeof row.runtime_seconds === 'number' ? ` · ${row.runtime_seconds.toFixed(1)}s` : ''}
                    {row.status === 'completed' && row.frame_count > 0 ? ` · ${row.frame_count} frames` : ''}
                  </Text>
                  {row.status === 'completed' && row.metrics ? (
                    <Text style={{ color: C.text, fontSize: 11 }}>
                      Shell {row.metrics.local_shell_residue_count} res · BB RMSD {row.metrics.local_backbone_rmsd_angstrom.toFixed(3)} Å · Heavy RMSD {row.metrics.local_heavy_atom_rmsd_angstrom.toFixed(3)} Å · Clashes Mut {row.metrics.clashes.mutant_before}→{row.metrics.clashes.mutant_after}
                    </Text>
                  ) : row.error_message ? (
                    <Text style={{ color: stColor, fontSize: 11 }}>
                      {row.error_message}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    {row.status === 'completed' && (
                      <TouchableOpacity
                        testID={`mutant-history-reopen-${row.id}`}
                        style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12, borderColor: C.accent }]}
                        onPress={() => reopenSavedMutation(row)}
                        disabled={running || isReopening || isDeleting}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.btnSecondaryText, { color: C.accent }]}>
                          {isReopening ? 'Downloading…' : '▶ Open in 3D Animation'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      testID={`mutant-history-delete-${row.id}`}
                      style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 12, borderColor: C.warn }]}
                      onPress={() => deleteHistoryEntry(row)}
                      disabled={isDeleting || isReopening}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.btnSecondaryText, { color: C.warn }]}>
                        {isDeleting ? 'Deleting…' : 'Delete'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
            {historyHasMore && (
              <TouchableOpacity
                testID="mutant-history-load-more-button"
                style={[styles.btnSecondary, { marginTop: 4, paddingVertical: 9, alignItems: 'center' }]}
                onPress={() => loadHistory(historyPage + 1, true)}
                disabled={historyLoading}
                activeOpacity={0.8}
              >
                <Text style={styles.btnSecondaryText}>
                  {historyLoading ? 'Loading more…' : 'Load More History'}
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </Card>

      {/* ── SECONDARY: INTERNAL BACKEND EXECUTION LOG (COLLAPSIBLE) ── */}
      <Card>
        <TouchableOpacity
          testID="mutant-backend-log-toggle"
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          onPress={() => setShowBackendDetails(v => !v)}
          activeOpacity={0.8}
        >
          <View>
            <Text style={styles.sectionTitle}>BACKEND EXECUTION LOG (INTERNAL)</Text>
            <Text style={{ color: C.muted, fontSize: 11 }}>
              Tap to {showBackendDetails ? 'hide' : 'inspect'} live request &amp; backend stage timings
            </Text>
          </View>
          <Text style={{ color: C.accent, fontSize: 12, fontWeight: '700' }}>
            {showBackendDetails ? '▲ Hide' : '▼ Show'}
          </Text>
        </TouchableOpacity>

        {showBackendDetails && (
          <View style={{ marginTop: 14 }}>
            {timeline.map((stage, idx) => {
              const badgeColor =
                stage.status === 'completed' ? C.accent :
                stage.status === 'active' ? C.gold :
                stage.status === 'failed' ? C.warn :
                stage.status === 'cancelled' ? C.purple : C.muted;
              const statusLabel =
                stage.status === 'completed' ? 'DONE' :
                stage.status === 'active' ? 'ACTIVE' :
                stage.status === 'failed' ? 'FAILED' :
                stage.status === 'cancelled' ? 'CANCELLED' : 'PENDING';
              return (
                <View
                  key={stage.key}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    paddingVertical: 5,
                    borderTopWidth: idx === 0 ? 0 : 1,
                    borderTopColor: 'rgba(14,58,85,0.45)',
                    gap: 8,
                  }}
                >
                  <Text style={{ color: badgeColor, fontSize: 11, fontWeight: '700', width: 20 }}>
                    {idx + 1}.
                  </Text>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ color: stage.status === 'pending' ? C.muted : C.text, fontSize: 11, fontWeight: '600', flex: 1 }}>
                        {stage.label}
                      </Text>
                      <Text style={{ color: badgeColor, fontSize: 10, fontWeight: '700' }}>
                        {statusLabel}{typeof stage.durationMs === 'number' ? ` · ${stage.durationMs >= 1000 ? `${(stage.durationMs / 1000).toFixed(1)}s` : `${stage.durationMs}ms`}` : ''}
                      </Text>
                    </View>
                    {stage.detail ? (
                      <Text style={{ color: stage.status === 'failed' ? C.warn : C.muted, fontSize: 10, marginTop: 2 }}>
                        {stage.detail}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </Card>

      {!pdbText && !loading && (
        <Card>
          <Text style={[styles.cardTitle, { fontSize: 15 }]}>How it works</Text>
          {[
            '1. Upload a protein .pdb file (≤500 standard residues)',
            '2. Pick a residue and choose the target amino acid',
            '3. Run server-side PDBFixer + OpenMM (CPU) restrained minimization',
            '4. Toggle between the minimized Wild-Type and Mutant 3D structures',
            '5. Inspect local RMSD, neighbor counts, steric clashes, and restraint metrics',
          ].map((t, i) => (
            <Text key={i} style={{ color: C.text, fontSize: 13, marginBottom: 8 }}>{t}</Text>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

// ─── LIGAND DOCKING TAB ───────────────────────────────────────────────────────
interface SDFAtom { x: number; y: number; z: number; element: string; }
interface SDFBond { from: number; to: number; type: number; }

function parseSDF(text: string): { atoms: SDFAtom[]; bonds: SDFBond[] } {
  const atoms: SDFAtom[] = []; const bonds: SDFBond[] = [];
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 4) return { atoms, bonds };
  const atomCount = parseInt(lines[3].slice(0, 3).trim(), 10) || 0;
  const bondCount = parseInt(lines[3].slice(3, 6).trim(), 10) || 0;
  for (let i = 0; i < atomCount; i++) {
    const l = lines[4 + i] || '';
    const x = parseFloat(l.slice(0, 10).trim()), y = parseFloat(l.slice(10, 20).trim()), z = parseFloat(l.slice(20, 30).trim());
    const element = l.slice(31, 34).trim() || 'C';
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) atoms.push({ x, y, z, element });
  }
  for (let i = 0; i < bondCount; i++) {
    const l = lines[4 + atomCount + i] || '';
    const from = parseInt(l.slice(0, 3).trim(), 10) - 1, to = parseInt(l.slice(3, 6).trim(), 10) - 1, type = parseInt(l.slice(6, 9).trim(), 10) || 1;
    if (Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to >= 0 && from < atoms.length && to < atoms.length) {
      bonds.push({ from, to, type });
    }
  }
  return { atoms, bonds };
}

interface SavedManualPose {
  id: string;
  label: string;
  source: 'manual' | 'optimized';
  affinity: number;
  pdbqt: string;
  clashes: number;
  hbonds: number;
}

const ZERO_TRANSFORM: RigidBodyTransform = {
  translation: [0, 0, 0],
  rotation_euler_deg: [0, 0, 0],
};

function DockingTab() {
  const { signOut } = useAuth();
  const { publishToolContext } = useBioAnalyzerContext();
  const [protText, setProtText] = useState('');
  const [protFile, setProtFile] = useState('');
  const [ligText, setLigText] = useState('');
  const [ligFile, setLigFile] = useState('');
  const [ligFormat, setLigFormat] = useState<LigandFormat>('sdf');
  const [loadingProt, setLoadingProt] = useState(false);
  const [loadingLig, setLoadingLig] = useState(false);

  // Preparation options & result
  const [removeWaters, setRemoveWaters] = useState(true);
  const [removeHet, setRemoveHet] = useState(true);
  const [retainCuratedCofactors, setRetainCuratedCofactors] = useState(false);
  const [availableChains, setAvailableChains] = useState<string[]>([]);
  const [selectedChains, setSelectedChains] = useState<string[]>([]);
  const [pdbInspect, setPdbInspect] = useState<PdbDockingInspection | null>(null);
  const [boxMode, setBoxMode] = useState<'reference' | 'custom' | 'receptor_center'>('reference');
  const [refLigName, setRefLigName] = useState('');
  const [boxCenterX, setBoxCenterX] = useState('');
  const [boxCenterY, setBoxCenterY] = useState('');
  const [boxCenterZ, setBoxCenterZ] = useState('');
  const [boxSizeX, setBoxSizeX] = useState('22');
  const [boxSizeY, setBoxSizeY] = useState('22');
  const [boxSizeZ, setBoxSizeZ] = useState('22');
  const [ligProtMode, setLigProtMode] = useState<'preserve_input' | 'heuristic_ph'>('preserve_input');
  const [ligPhStr, setLigPhStr] = useState('7.4');
  const [preparing, setPreparing] = useState(false);
  const [prepResp, setPrepResp] = useState<DockingPrepareResponse | null>(null);
  const [dockError, setDockError] = useState<{ message: string; isAuth: boolean } | null>(null);

  // Interactive 3D viewer + 6-DOF rigid-body state
  const [viewerMode, setViewerMode] = useState<'orbit' | 'drag'>('orbit');
  const [transform, setTransform] = useState<RigidBodyTransform>(ZERO_TRANSFORM);
  const [basePosePdbqt, setBasePosePdbqt] = useState<string | null>(null);
  const [activePoseLabel, setActivePoseLabel] = useState('Prepared Ligand');
  const [viewerCmd, setViewerCmd] = useState<{ seq: number; payload: Record<string, any> } | null>(null);
  const cmdSeqRef = useRef(0);
  const transformRef = useRef<RigidBodyTransform>(ZERO_TRANSFORM);
  transformRef.current = transform;
  const basePoseRef = useRef<string | null>(null);
  basePoseRef.current = basePosePdbqt;

  // Live Vina score & interactions state
  const [scoreStatus, setScoreStatus] = useState<'idle' | 'scoring' | 'ready' | 'error'>('idle');
  const [scoreResp, setScoreResp] = useState<DockingScoreResponse | null>(null);
  const [isScoreStale, setIsScoreStale] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const scorerRef = useRef<DebouncedPoseScorer | null>(null);
  if (!scorerRef.current) scorerRef.current = new DebouncedPoseScorer(220);

  // Local optimization state (/optimize)
  const [optimizing, setOptimizing] = useState(false);
  const [optCandidate, setOptCandidate] = useState<DockingOptimizeResponse | null>(null);

  // Automatic docking job state (/run)
  const [exhaustiveness, setExhaustiveness] = useState(8);
  const [nPoses, setNPoses] = useState(9);
  const [dockJob, setDockJob] = useState<DockingJobResponse | null>(null);
  const [savedPoses, setSavedPoses] = useState<SavedManualPose[]>([]);
  const [pollError, setPollError] = useState<string | null>(null);
  const [pollStoppedJobId, setPollStoppedJobId] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollInFlightRef = useRef(false);
  const pollErrorCountRef = useRef(0);

  const sendViewerCmd = (payload: Record<string, any>) => {
    cmdSeqRef.current += 1;
    setViewerCmd({ seq: cmdSeqRef.current, payload });
  };

  useEffect(() => {
    return () => {
      scorerRef.current?.cancel();
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const triggerLiveScore = (
    sessionId: string,
    nextTransform: RigidBodyTransform,
    basePdbqt: string | null,
    immediate: boolean = false
  ) => {
    scorerRef.current?.schedule(
      poseSeq => ({
        session_id: sessionId,
        pose_seq: poseSeq,
        reject_stale: false,
        transform: nextTransform,
        base_pose_pdbqt: basePdbqt,
        return_transformed_sdf: false,
      }),
      (req, signal) => scoreManualPose(req, { signal }),
      {
        onScoringStart: () => {
          setScoreStatus('scoring');
          setIsScoreStale(true);
          setScoreError(null);
        },
        onScored: resp => {
          setScoreResp(resp);
          setIsScoreStale(false);
          setScoreStatus('ready');
          setScoreError(null);
          if (resp.transformed_pdbqt) {
            sendViewerCmd({
              action: 'UPDATE_LIGAND',
              ligandText: resp.transformed_pdbqt,
              format: 'pdbqt',
              statusLabel: `Vina: ${resp.vina_score.total_kcal_mol.toFixed(2)} kcal/mol`,
            });
          }
        },
        onError: err => {
          setScoreResp(null);
          setIsScoreStale(true);
          setScoreStatus('error');
          setScoreError(err.message);
          if (err.isAuth) setDockError({ message: err.message, isAuth: true });
        },
      },
      immediate
    );
  };

  const pickProtein = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      setLoadingProt(true);
      const text = await readFileAsText(res.assets[0].uri);
      if (parsePDB(text).length === 0) {
        showAlert('Invalid PDB', 'No valid ATOM/HETATM coordinates found in this PDB file.');
        setLoadingProt(false);
        return;
      }
      const atoms = parsePDB(text);
      const cx = atoms.reduce((s, a) => s + a.x, 0) / atoms.length;
      const cy = atoms.reduce((s, a) => s + a.y, 0) / atoms.length;
      const cz = atoms.reduce((s, a) => s + a.z, 0) / atoms.length;
      setBoxCenterX(cx.toFixed(2));
      setBoxCenterY(cy.toFixed(2));
      setBoxCenterZ(cz.toFixed(2));
      const inspected = inspectProteinPdbForDocking(text);
      setPdbInspect(inspected);
      setAvailableChains(inspected.chains);
      setSelectedChains([]);
      setRetainCuratedCofactors(false);
      if (inspected.detectedLigands.length > 0) {
        setRefLigName(inspected.detectedLigands[0].resname);
      } else {
        setRefLigName('');
      }
      setProtText(text);
      setProtFile(res.assets[0].name);
      setPrepResp(null);
      setScoreResp(null);
      setOptCandidate(null);
      setDockJob(null);
      setDockError(null);
      setLoadingProt(false);
    } catch {
      showAlert('Error', 'Could not read PDB file.');
      setLoadingProt(false);
    }
  };

  const pickLigand = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      setLoadingLig(true);
      const asset = res.assets[0];
      let fmt: LigandFormat;
      try {
        fmt = detectLigandFormat(asset.name);
      } catch (e) {
        showAlert('Unsupported Ligand Format', e instanceof Error ? e.message : 'Unsupported ligand format.');
        setLoadingLig(false);
        return;
      }
      const text = await readFileAsText(asset.uri);
      if (!text.trim()) {
        showAlert('Empty File', 'The selected ligand file is empty.');
        setLoadingLig(false);
        return;
      }
      setLigText(text);
      setLigFile(asset.name);
      setLigFormat(fmt);
      if (fmt === 'pdbqt') {
        setLigProtMode('preserve_input');
      }
      setPrepResp(null);
      setScoreResp(null);
      setOptCandidate(null);
      setDockJob(null);
      setDockError(null);
      setLoadingLig(false);
    } catch {
      showAlert('Error', 'Could not read ligand file.');
      setLoadingLig(false);
    }
  };

  const runPrepare = async () => {
    if (!protText || !ligText || preparing) return;
    let customBox: { center: [number, number, number]; size: [number, number, number] } | null = null;
    if (boxMode === 'custom') {
      const cx = parseFloat(boxCenterX), cy = parseFloat(boxCenterY), cz = parseFloat(boxCenterZ);
      const sx = parseFloat(boxSizeX), sy = parseFloat(boxSizeY), sz = parseFloat(boxSizeZ);
      if (
        !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz) ||
        !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) ||
        sx < 5 || sx > 40 || sy < 5 || sy > 40 || sz < 5 || sz > 40
      ) {
        setDockError({ message: 'Enter finite custom box center (X, Y, Z) and independent X, Y, Z sizes between 5 and 40 Å.', isAuth: false });
        return;
      }
      customBox = { center: [cx, cy, cz], size: [sx, sy, sz] };
    }
    if (boxMode === 'reference') {
      const key = refLigName.trim().toUpperCase();
      if (!key) {
        setDockError({
          message: 'Select or enter a co-crystallized reference ligand name (e.g. BEN), or switch to Custom Box / Receptor Center (Exploratory).',
          isAuth: false,
        });
        return;
      }
      if (pdbInspect) {
        if (pdbInspect.detectedLigands.length === 0) {
          setDockError({
            message: 'No co-crystallized HETATM ligands were detected in this PDB. Switch to Custom Box or Receptor Center (Exploratory).',
            isAuth: false,
          });
          return;
        }
        const matching = pdbInspect.detectedLigands.filter(l => l.resname === key);
        if (matching.length === 0) {
          const avail = Array.from(new Set(pdbInspect.detectedLigands.map(l => l.resname))).join(', ');
          setDockError({
            message: `Reference ligand '${key}' was not detected in this PDB. Detected ligands: ${avail}.`,
            isAuth: false,
          });
          return;
        }
        if (selectedChains.length > 0 && !matching.some(l => selectedChains.includes(l.chain_id))) {
          const ligChains = Array.from(new Set(matching.map(l => l.chain_id))).join(', ');
          setDockError({
            message: `Reference ligand '${key}' is on chain ${ligChains}, which is excluded by your current chain selection (${selectedChains.join(', ')}). Include chain ${ligChains} or select another binding site.`,
            isAuth: false,
          });
          return;
        }
      }
    }

    let parsedLigPh = 7.4;
    if (ligProtMode === 'heuristic_ph') {
      if (ligFormat === 'pdbqt') {
        setDockError({
          message: 'Heuristic pH protonation is not supported for raw PDBQT uploads. Switch to Preserve Input or upload SDF, MOL, MOL2, or PDB.',
          isAuth: false,
        });
        return;
      }
      parsedLigPh = parseFloat(ligPhStr);
      if (!Number.isFinite(parsedLigPh) || parsedLigPh < 1.0 || parsedLigPh > 14.0) {
        setDockError({ message: 'Enter a valid ligand protonation pH between 1.0 and 14.0.', isAuth: false });
        return;
      }
    }

    setPreparing(true);
    setDockError(null);
    setOptCandidate(null);
    setDockJob(null);
    setSavedPoses([]);
    transformRef.current = ZERO_TRANSFORM;
    basePoseRef.current = null;
    setTransform(ZERO_TRANSFORM);
    setBasePosePdbqt(null);
    setScoreResp(null);
    setIsScoreStale(true);
    setScoreError(null);
    setActivePoseLabel('Prepared Ligand');
    try {
      const resp = await prepareDockingSession({
        protein_pdb: protText,
        ligand_text: ligText,
        receptor_options: {
          chains: selectedChains.length > 0 ? selectedChains : null,
          remove_waters: removeWaters,
          remove_heteroatoms: removeHet,
          retain_cofactors_and_metals: false,
          retain_curated_cofactors: retainCuratedCofactors,
          ph: 7.4,
        },
        ligand_options: {
          format: ligFormat,
          protonation_mode: ligProtMode,
          ph: parsedLigPh,
          generate_3d_if_2d: true,
        },
        box: customBox,
        reference_ligand_resname: boxMode === 'reference' ? refLigName.trim().toUpperCase() : null,
        use_receptor_centroid_box: boxMode === 'receptor_center',
        box_padding_angstrom: 6.0,
      });
      setPrepResp(resp);
      setViewerMode('orbit');
      triggerLiveScore(resp.session_id, ZERO_TRANSFORM, null, true);
    } catch (err) {
      const isAuth = err instanceof DockingApiError && err.isAuth;
      setDockError({
        message: err instanceof Error ? err.message : 'Could not prepare receptor and ligand.',
        isAuth,
      });
    } finally {
      setPreparing(false);
    }
  };

  const updateTransformAndScore = (
    updater: (prev: RigidBodyTransform) => RigidBodyTransform,
    immediate: boolean = false
  ) => {
    if (!prepResp) return;
    setOptCandidate(null);
    const next = updater(transformRef.current);
    transformRef.current = next;
    setTransform(next);
    setIsScoreStale(true);
    setScoreStatus('scoring');
    setScoreError(null);
    triggerLiveScore(prepResp.session_id, next, basePoseRef.current, immediate);
  };

  const handleViewerMessage = (msg: any) => {
    if (!prepResp || !msg) return;
    if (msg.type === 'LIGAND_DRAG_DELTA' || msg.type === 'LIGAND_DRAG_END') {
      const dx = Number(msg.dx) || 0;
      const dy = Number(msg.dy) || 0;
      const dz = Number(msg.dz) || 0;
      const immediate = msg.type === 'LIGAND_DRAG_END';
      if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4) {
        updateTransformAndScore(
          prev => ({
            ...prev,
            translation: [
              Number((prev.translation[0] + dx).toFixed(3)),
              Number((prev.translation[1] + dy).toFixed(3)),
              Number((prev.translation[2] + dz).toFixed(3)),
            ],
          }),
          immediate
        );
      } else if (immediate) {
        triggerLiveScore(prepResp.session_id, transformRef.current, basePoseRef.current, true);
      }
    }
  };

  const toggleViewerMode = (nextMode: 'orbit' | 'drag') => {
    setViewerMode(nextMode);
    sendViewerCmd({ action: 'SET_MODE', mode: nextMode });
  };

  const resetPose = () => {
    if (!prepResp) return;
    setOptCandidate(null);
    basePoseRef.current = null;
    transformRef.current = ZERO_TRANSFORM;
    setBasePosePdbqt(null);
    setActivePoseLabel('Prepared Ligand');
    setTransform(ZERO_TRANSFORM);
    setScoreResp(null);
    setIsScoreStale(true);
    setScoreStatus('scoring');
    setScoreError(null);
    if (prepResp.prepared_ligand_pdbqt) {
      sendViewerCmd({
        action: 'UPDATE_LIGAND',
        ligandText: prepResp.prepared_ligand_pdbqt,
        format: 'pdbqt',
        statusLabel: 'Prepared Ligand · Scoring…',
      });
    }
    triggerLiveScore(prepResp.session_id, ZERO_TRANSFORM, null, true);
  };

  const saveCurrentManualPose = () => {
    if (!scoreResp?.transformed_pdbqt) return;
    const entry: SavedManualPose = {
      id: `manual-${Date.now()}`,
      label: `Manual Pose #${savedPoses.length + 1}`,
      source: 'manual',
      affinity: scoreResp.vina_score.total_kcal_mol,
      pdbqt: scoreResp.transformed_pdbqt,
      clashes: scoreResp.interactions.steric_clashes,
      hbonds: scoreResp.interactions.hydrogen_bonds,
    };
    setSavedPoses(prev => [entry, ...prev]);
  };

  const runLocalOptimize = async () => {
    if (!prepResp || optimizing) return;
    setOptimizing(true);
    setDockError(null);
    try {
      const opt = await optimizeManualPose({
        session_id: prepResp.session_id,
        pose_seq: (scorerRef.current?.getLatestSeq() ?? 0) + 1,
        transform: transformRef.current,
        base_pose_pdbqt: basePoseRef.current,
        max_steps: 0,
      });
      setOptCandidate(opt);
      sendViewerCmd({
        action: 'UPDATE_LIGAND',
        ligandText: opt.optimized_pdbqt,
        format: 'pdbqt',
        highlightColor: '#a78bfa',
        statusLabel: `Optimized preview: ${opt.optimized_score.total_kcal_mol.toFixed(2)} kcal/mol`,
      });
    } catch (err) {
      const isAuth = err instanceof DockingApiError && err.isAuth;
      setDockError({ message: err instanceof Error ? err.message : 'Local optimization failed.', isAuth });
    } finally {
      setOptimizing(false);
    }
  };

  const acceptOptimizedPose = () => {
    if (!prepResp || !optCandidate) return;
    const acceptedPdbqt = optCandidate.optimized_pdbqt;
    setSavedPoses(prev => [
      {
        id: `opt-${Date.now()}`,
        label: `Optimized Pose #${prev.length + 1}`,
        source: 'optimized',
        affinity: optCandidate.optimized_score.total_kcal_mol,
        pdbqt: acceptedPdbqt,
        clashes: optCandidate.optimized_interactions.steric_clashes,
        hbonds: optCandidate.optimized_interactions.hydrogen_bonds,
      },
      ...prev,
    ]);
    basePoseRef.current = acceptedPdbqt;
    transformRef.current = ZERO_TRANSFORM;
    setBasePosePdbqt(acceptedPdbqt);
    setActivePoseLabel('Accepted Optimized Pose');
    setTransform(ZERO_TRANSFORM);
    setOptCandidate(null);
    setScoreResp(null);
    setIsScoreStale(true);
    setScoreStatus('scoring');
    setScoreError(null);
    triggerLiveScore(prepResp.session_id, ZERO_TRANSFORM, acceptedPdbqt, true);
  };

  const rejectOptimizedPose = () => {
    setOptCandidate(null);
    if (scoreResp?.transformed_pdbqt) {
      sendViewerCmd({
        action: 'UPDATE_LIGAND',
        ligandText: scoreResp.transformed_pdbqt,
        format: 'pdbqt',
        statusLabel: `Vina: ${scoreResp.vina_score.total_kcal_mol.toFixed(2)} kcal/mol`,
      });
    }
  };

  const loadPoseIntoInteractiveViewer = (pdbqt: string, label: string) => {
    if (!prepResp) return;
    setOptCandidate(null);
    basePoseRef.current = pdbqt;
    transformRef.current = ZERO_TRANSFORM;
    setBasePosePdbqt(pdbqt);
    setActivePoseLabel(label);
    setTransform(ZERO_TRANSFORM);
    setScoreResp(null);
    setIsScoreStale(true);
    setScoreStatus('scoring');
    setScoreError(null);
    sendViewerCmd({
      action: 'UPDATE_LIGAND',
      ligandText: pdbqt,
      format: 'pdbqt',
      statusLabel: `${label} · Scoring…`,
    });
    triggerLiveScore(prepResp.session_id, ZERO_TRANSFORM, pdbqt, true);
  };

  const startJobPolling = (jobId: string) => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    pollInFlightRef.current = false;
    pollErrorCountRef.current = 0;
    setPollError(null);
    setPollStoppedJobId(null);

    pollTimerRef.current = setInterval(async () => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const updated = await getDockingJob(jobId);
        pollErrorCountRef.current = 0;
        setPollError(null);
        setDockJob(updated);
        if (updated.status === 'completed' || updated.status === 'failed' || updated.status === 'cancelled') {
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          if (updated.status === 'completed' && updated.poses.length > 0) {
            loadPoseIntoInteractiveViewer(updated.poses[0].pdbqt, `Auto-Docked Pose #1`);
          }
        }
      } catch (err) {
        pollErrorCountRef.current += 1;
        const msg = err instanceof Error ? err.message : 'Network error checking docking status.';
        if (pollErrorCountRef.current >= 3) {
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setPollError(`Status polling paused after 3 network errors: ${msg}`);
          setPollStoppedJobId(jobId);
        } else {
          setPollError(`Transient polling error (${pollErrorCountRef.current}/3): retrying…`);
        }
      } finally {
        pollInFlightRef.current = false;
      }
    }, 900);
  };

  const runAutoDock = async () => {
    if (!prepResp) return;
    if (dockJob && (dockJob.status === 'queued' || dockJob.status === 'running') && !pollStoppedJobId) return;
    setDockError(null);
    setPollError(null);
    setPollStoppedJobId(null);
    try {
      const job = await startAutomaticDocking({
        session_id: prepResp.session_id,
        box: prepResp.box,
        parameters: {
          exhaustiveness,
          n_poses: nPoses,
          energy_range: 3.0,
          seed: 42,
          cpu_threads: 4,
        },
      });
      setDockJob(job);
      startJobPolling(job.job_id);
    } catch (err) {
      const isAuth = err instanceof DockingApiError && err.isAuth;
      setDockError({ message: err instanceof Error ? err.message : 'Could not start automatic docking.', isAuth });
    }
  };

  const cancelAutoDock = async () => {
    if (!dockJob) return;
    try {
      const cancelled = await cancelDockingJob(dockJob.job_id);
      setDockJob(cancelled);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    } catch (err) {
      setDockError({ message: err instanceof Error ? err.message : 'Could not cancel docking job.', isAuth: false });
    }
  };

  const isDockingActive = (dockJob?.status === 'queued' || dockJob?.status === 'running') && !pollStoppedJobId;

  useEffect(() => {
    if (!protFile && !ligFile && !prepResp && !dockError && !preparing) return;
    const combinedError = dockError?.message ?? scoreError ?? pollError ?? null;
    const prepStatus = preparing
      ? 'preparing'
      : prepResp
        ? 'ready'
        : dockError
          ? 'error'
          : 'idle';
    const ctxStatus = preparing
      ? 'preparing'
      : isDockingActive || optimizing || scoreStatus === 'scoring'
        ? 'running'
        : combinedError
          ? 'error'
          : isScoreStale
            ? 'stale'
            : prepResp
              ? 'ready'
              : 'idle';
    const hasCurrentScore = Boolean(scoreResp && scoreStatus === 'ready' && !isScoreStale);

    publishToolContext('dock', {
      status: ctxStatus,
      analysisId: prepResp?.session_id ?? null,
      data: {
        kind: 'dock',
        sessionId: prepResp?.session_id ?? null,
        receptorName: protFile || null,
        ligandName: ligFile || null,
        ligandFormat: ligFile ? ligFormat : null,
        selectedChains: selectedChains.length > 0 ? selectedChains : (prepResp?.preparation.chains_included ?? availableChains),
        availableChains: prepResp?.preparation.chains_available ?? availableChains,
        preparationStatus: prepStatus,
        preparationWarnings: prepResp?.preparation.warnings ?? [],
        box: prepResp
          ? {
              source: prepResp.box_source,
              center: prepResp.box.center,
              size: prepResp.box.size,
              volumeA3: Math.round(prepResp.box.size[0] * prepResp.box.size[1] * prepResp.box.size[2]),
            }
          : null,
        protonation: prepResp
          ? {
              mode: prepResp.preparation.ligand_protonation_mode ?? ligProtMode,
              applied: Boolean(prepResp.preparation.ligand_protonation_applied),
              ph: prepResp.preparation.ligand_protonation_ph ?? null,
              inputCharge: prepResp.preparation.ligand_input_formal_charge ?? prepResp.preparation.ligand_formal_charge,
              finalCharge: prepResp.preparation.ligand_formal_charge,
            }
          : null,
        cofactors: {
          retainCurated: retainCuratedCofactors,
          retained: prepResp?.preparation.retained_cofactors ?? [],
          removed: prepResp?.preparation.removed_cofactors ?? [],
          unsupportedDetected: pdbInspect?.detectedUnsupportedCofactors ?? [],
          metalsDetected: prepResp?.preparation.detected_metals ?? pdbInspect?.detectedMetals ?? [],
          templateVersion: prepResp?.preparation.cofactor_template_version ?? null,
        },
        activePose: {
          label: activePoseLabel,
          poseSeq: hasCurrentScore ? scoreResp!.pose_seq : null,
          translationA: transform.translation,
          rotationEulerDeg: transform.rotation_euler_deg,
          centroidA: hasCurrentScore ? scoreResp!.ligand_centroid : null,
          nearestReceptorAtomA: hasCurrentScore ? (scoreResp!.nearest_receptor_atom_angstrom ?? null) : null,
        },
        scoreStatus,
        scoreIsStale: isScoreStale,
        vinaScore: hasCurrentScore
          ? {
              totalKcalMol: scoreResp!.vina_score.total_kcal_mol,
              ligInterKcalMol: scoreResp!.vina_score.lig_inter_kcal_mol,
              ligIntraKcalMol: scoreResp!.vina_score.lig_intra_kcal_mol,
              torsionsKcalMol: scoreResp!.vina_score.torsions_kcal_mol,
              latencyMs: scoreResp!.latency_ms,
            }
          : null,
        interactions: hasCurrentScore
          ? {
              hydrogenBonds: scoreResp!.interactions.hydrogen_bonds,
              hydrophobicContacts: scoreResp!.interactions.hydrophobic_contacts,
              saltBridges: scoreResp!.interactions.salt_bridges,
              stericClashes: scoreResp!.interactions.steric_clashes,
              topContacts: (scoreResp!.interactions.contacts || []).slice(0, 12).map(c => ({
                type: c.interaction_type,
                receptorResidue: c.receptor_residue,
                receptorAtom: c.receptor_atom,
                ligandAtom: c.ligand_atom,
                distanceA: c.distance_angstrom,
              })),
            }
          : null,
        optimization: optCandidate
          ? {
              available: true,
              beforeKcalMol: optCandidate.manual_before_score.total_kcal_mol,
              afterKcalMol: optCandidate.optimized_score.total_kcal_mol,
              latencyMs: optCandidate.latency_ms,
            }
          : null,
        autoDock: {
          jobId: dockJob?.job_id ?? null,
          status: dockJob?.status ?? null,
          exhaustiveness,
          requestedPoses: nPoses,
          poses: (dockJob?.poses ?? []).slice(0, 10).map(p => ({
            rank: p.rank,
            affinityKcalMol: p.affinity_kcal_mol,
            rmsdLbA: p.rmsd_lb_angstrom,
            rmsdUbA: p.rmsd_ub_angstrom,
          })),
        },
        activeError: combinedError,
        scientificNote: DOCKING_SCIENTIFIC_GUARDRAIL,
      },
    });
  }, [
    protFile,
    ligFile,
    ligFormat,
    selectedChains,
    availableChains,
    pdbInspect,
    preparing,
    prepResp,
    dockError,
    ligProtMode,
    retainCuratedCofactors,
    activePoseLabel,
    transform,
    scoreStatus,
    isScoreStale,
    scoreResp,
    scoreError,
    optimizing,
    optCandidate,
    dockJob,
    exhaustiveness,
    nPoses,
    pollError,
    isDockingActive,
    publishToolContext,
  ]);

  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <Card>
        <Pill label="AUTODOCK VINA · DRAG-AND-SCORE + AUTO-DOCK" />
        <Text style={styles.cardTitle}>Molecular Docking &amp; Interactive Scoring</Text>
        <Text style={styles.cardDesc}>
          Prepare receptor (PDBFixer + Meeko) and ligand (RDKit + Meeko), manipulate the ligand in 3D with real-time AutoDock Vina score-only evaluation, optimize poses locally, or run full automatic Vina docking.
        </Text>
      </Card>

      {/* 1. INPUT & PREPARATION */}
      <Card>
        <Text style={styles.sectionTitle}>1. UPLOAD PROTEIN &amp; LIGAND</Text>
        <TouchableOpacity testID="docking-upload-protein-button" style={styles.uploadBox} onPress={pickProtein} activeOpacity={0.8} disabled={preparing || isDockingActive}>
          {loadingProt ? <ActivityIndicator color={C.accent} /> : <>
            <View style={styles.uploadIconBox}><LucideIcon name='flask' size={22} color={C.accent} /></View>
            <Text style={styles.uploadText}>{protFile || 'Tap to upload receptor .pdb'}</Text>
            <Text style={styles.uploadSub}>Protein Data Bank (.pdb, max 5 MB)</Text>
          </>}
        </TouchableOpacity>

        {availableChains.length > 1 && (
          <View style={{ marginTop: 10 }}>
            <Text style={styles.inputLabel}>RECEPTOR CHAINS (OPTIONAL · DEFAULT: ALL)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              <TouchableOpacity
                style={[styles.modeBtn, selectedChains.length === 0 && styles.modeBtnActive]}
                onPress={() => setSelectedChains([])}
                disabled={preparing || isDockingActive}
              >
                <Text style={[styles.modeBtnText, selectedChains.length === 0 && { color: C.onAccent }]}>All ({availableChains.join(',')})</Text>
              </TouchableOpacity>
              {availableChains.map(ch => {
                const active = selectedChains.includes(ch);
                return (
                  <TouchableOpacity
                    key={ch}
                    style={[styles.modeBtn, active && styles.modeBtnActive]}
                    onPress={() =>
                      setSelectedChains(prev =>
                        prev.includes(ch) ? prev.filter(c => c !== ch) : [...prev, ch]
                      )
                    }
                    disabled={preparing || isDockingActive}
                  >
                    <Text style={[styles.modeBtnText, active && { color: C.onAccent }]}>Chain {ch}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {pdbInspect && (pdbInspect.detectedMetals.length > 0 || pdbInspect.detectedCofactors.length > 0) && (
          <View style={[styles.noticeBox, { marginTop: 10 }]}>
            {pdbInspect.detectedMetals.length > 0 && (
              <Text style={styles.noticeTxt}>
                ⚠ Detected metal ion(s): {pdbInspect.detectedMetals.join(', ')}. Standard Vina docking does not model metal coordination geometry; metals are removed when "Remove heteroatoms" is enabled.
              </Text>
            )}
            {pdbInspect.detectedSupportedCofactors.length > 0 && (
              <Text style={[styles.noticeTxt, pdbInspect.detectedMetals.length > 0 ? { marginTop: 4 } : undefined]}>
                ℹ Detected supported curated cofactor(s): {pdbInspect.detectedSupportedCofactors.join(', ')}. Enable "Retain supported cofactors" below to keep them as rigid receptor atoms (reference ligands remain excluded).
              </Text>
            )}
            {pdbInspect.detectedUnsupportedCofactors.length > 0 && (
              <Text style={[styles.noticeTxt, (pdbInspect.detectedMetals.length > 0 || pdbInspect.detectedSupportedCofactors.length > 0) ? { marginTop: 4 } : undefined]}>
                ⚠ Detected unsupported cofactor(s): {pdbInspect.detectedUnsupportedCofactors.join(', ')}. These are not in the curated template registry (NAD/NAP/NDP/FAD) and cannot be retained automatically; keep "Remove heteroatoms" enabled.
              </Text>
            )}
          </View>
        )}

        <TouchableOpacity testID="docking-upload-ligand-button" style={[styles.uploadBox, { marginTop: 10 }]} onPress={pickLigand} activeOpacity={0.8} disabled={preparing || isDockingActive}>
          {loadingLig ? <ActivityIndicator color={C.gold} /> : <>
            <View style={styles.uploadIconBox}><LucideIcon name='atom' size={22} color={C.accent2} /></View>
            <Text style={styles.uploadText}>{ligFile || 'Tap to upload ligand (.sdf / .mol / .mol2 / .pdb / .pdbqt)'}</Text>
            <Text style={styles.uploadSub}>Format: {ligFormat.toUpperCase()} · single connected molecule (max 150 heavy atoms)</Text>
          </>}
        </TouchableOpacity>

        <Text style={[styles.inputLabel, { marginTop: 12 }]}>LIGAND PROTONATION</Text>
        <View style={[styles.btnRow, { marginTop: 4, marginBottom: 4 }]}>
          <TouchableOpacity
            testID="docking-protonation-preserve"
            style={[styles.modeBtn, ligProtMode === 'preserve_input' && styles.modeBtnActive]}
            onPress={() => setLigProtMode('preserve_input')}
            disabled={preparing || isDockingActive}
          >
            <Text style={[styles.modeBtnText, ligProtMode === 'preserve_input' && { color: C.onAccent }]}>Preserve Input (Default)</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="docking-protonation-heuristic"
            style={[
              styles.modeBtn,
              ligProtMode === 'heuristic_ph' && { backgroundColor: C.gold, borderColor: C.gold },
              ligFormat === 'pdbqt' && { opacity: 0.45 },
            ]}
            onPress={() => {
              if (ligFormat !== 'pdbqt') setLigProtMode('heuristic_ph');
            }}
            disabled={preparing || isDockingActive || ligFormat === 'pdbqt'}
          >
            <Text style={[styles.modeBtnText, ligProtMode === 'heuristic_ph' && { color: C.onAccent }]}>Heuristic pH (Open Babel)</Text>
          </TouchableOpacity>
        </View>
        {ligFormat === 'pdbqt' && (
          <Text style={{ color: C.muted, fontSize: 10, marginBottom: 4 }}>
            Heuristic pH protonation is disabled for raw PDBQT files because PDBQT lacks bond-order and formal-charge records.
          </Text>
        )}
        {ligProtMode === 'heuristic_ph' && ligFormat !== 'pdbqt' && (
          <View style={{ gap: 4, marginBottom: 4 }}>
            <TextInput
              testID="docking-ph-input"
              value={ligPhStr}
              onChangeText={setLigPhStr}
              placeholder="Target pH (1.0–14.0, default 7.4)"
              placeholderTextColor={C.muted}
              keyboardType="numeric"
              style={[styles.input, { minHeight: 40 }]}
            />
            <Text testID="docking-ph-warning" style={{ color: C.gold, fontSize: 10 }}>
              ⚠ Empirical bulk-water Open Babel pH heuristic — does not model binding-site pKa shifts or tautomer equilibria.
            </Text>
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
          <TouchableOpacity testID="docking-toggle-remove-waters" style={styles.toggleRow} onPress={() => setRemoveWaters(v => !v)} activeOpacity={0.8}>
            <View style={[styles.toggleBox, removeWaters && { backgroundColor: C.accent, borderColor: C.accent }]}>
              {removeWaters && <Text style={{ color: C.onAccent, fontSize: 11, fontWeight: '800' }}>✓</Text>}
            </View>
            <Text style={styles.toggleLabel}>Remove waters</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="docking-toggle-remove-het" style={styles.toggleRow} onPress={() => setRemoveHet(v => !v)} activeOpacity={0.8}>
            <View style={[styles.toggleBox, removeHet && { backgroundColor: C.accent, borderColor: C.accent }]}>
              {removeHet && <Text style={{ color: C.onAccent, fontSize: 11, fontWeight: '800' }}>✓</Text>}
            </View>
            <Text style={styles.toggleLabel}>Remove heteroatoms</Text>
          </TouchableOpacity>
          {pdbInspect && pdbInspect.detectedSupportedCofactors.length > 0 && (
            <TouchableOpacity testID="docking-toggle-retain-cofactors" style={styles.toggleRow} onPress={() => setRetainCuratedCofactors(v => !v)} activeOpacity={0.8}>
              <View style={[styles.toggleBox, retainCuratedCofactors && { backgroundColor: C.gold, borderColor: C.gold }]}>
                {retainCuratedCofactors && <Text style={{ color: C.onAccent, fontSize: 11, fontWeight: '800' }}>✓</Text>}
              </View>
              <Text style={styles.toggleLabel}>Retain supported cofactors</Text>
            </TouchableOpacity>
          )}
        </View>
        {retainCuratedCofactors && pdbInspect && pdbInspect.detectedSupportedCofactors.length > 0 && (
          <Text style={{ color: C.gold, fontSize: 10, marginTop: 4 }}>
            ⚠ Retained cofactors are treated as rigid receptor atoms by Vina (static pH 7.4 templates; no flexibility, redox, or metal-coordination modeling).
          </Text>
        )}

        <Text style={[styles.inputLabel, { marginTop: 12 }]}>BINDING-SITE DEFINITION</Text>
        <View style={[styles.btnRow, { marginTop: 4, marginBottom: 8 }]}>
          <TouchableOpacity
            testID="docking-box-mode-reference"
            style={[styles.modeBtn, boxMode === 'reference' && styles.modeBtnActive]}
            onPress={() => setBoxMode('reference')}
          >
            <Text style={[styles.modeBtnText, boxMode === 'reference' && { color: C.onAccent }]}>Ref. Ligand</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="docking-box-mode-custom"
            style={[styles.modeBtn, boxMode === 'custom' && styles.modeBtnActive]}
            onPress={() => setBoxMode('custom')}
          >
            <Text style={[styles.modeBtnText, boxMode === 'custom' && { color: C.onAccent }]}>Custom Box</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="docking-box-mode-receptor-center"
            style={[styles.modeBtn, boxMode === 'receptor_center' && { backgroundColor: C.gold, borderColor: C.gold }]}
            onPress={() => setBoxMode('receptor_center')}
          >
            <Text style={[styles.modeBtnText, boxMode === 'receptor_center' && { color: C.onAccent }]}>Receptor Center</Text>
          </TouchableOpacity>
        </View>

        {boxMode === 'reference' && (
          <View style={{ gap: 8 }}>
            {pdbInspect && pdbInspect.detectedLigands.length > 0 && (
              <View>
                <Text style={{ color: C.muted, fontSize: 10, marginBottom: 4 }}>
                  DETECTED CO-CRYSTALLIZED LIGANDS (TAP TO SELECT)
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {pdbInspect.detectedLigands.map(lig => {
                    const isSelected = refLigName.trim().toUpperCase() === lig.resname;
                    const chainExcluded = selectedChains.length > 0 && !selectedChains.includes(lig.chain_id);
                    return (
                      <TouchableOpacity
                        key={`${lig.chain_id}:${lig.resname}:${lig.res_seq}`}
                        style={[
                          styles.modeBtn,
                          isSelected && styles.modeBtnActive,
                          chainExcluded && { borderColor: C.warn },
                          { paddingVertical: 6, paddingHorizontal: 10 },
                        ]}
                        onPress={() => setRefLigName(lig.resname)}
                        disabled={preparing || isDockingActive}
                      >
                        <Text style={[styles.modeBtnText, isSelected && { color: C.onAccent }, { fontSize: 11 }]}>
                          {lig.resname} ({lig.chain_id}:{lig.res_seq} · {lig.atom_count} atoms · [{lig.centroid.map(v => v.toFixed(1)).join(', ')}])
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
            {pdbInspect && pdbInspect.detectedLigands.length === 0 && (
              <Text style={{ color: C.gold, fontSize: 11 }}>
                ⚠ No non-water HETATM ligands detected in this PDB. Switch to Custom Box or Receptor Center (Exploratory).
              </Text>
            )}
            {pdbInspect && selectedChains.length > 0 && refLigName.trim() !== '' &&
              pdbInspect.detectedLigands.some(l => l.resname === refLigName.trim().toUpperCase()) &&
              !pdbInspect.detectedLigands.some(l => l.resname === refLigName.trim().toUpperCase() && selectedChains.includes(l.chain_id)) && (
                <Text style={{ color: C.warn, fontSize: 11 }}>
                  ⚠ Selected reference ligand '{refLigName.trim().toUpperCase()}' belongs to an excluded chain. Include its chain above or pick another binding site.
                </Text>
              )}
            <TextInput
              testID="docking-ref-ligand-input"
              value={refLigName}
              onChangeText={setRefLigName}
              placeholder="Co-crystallized ligand residue name (e.g. BEN for 3PTB)…"
              placeholderTextColor={C.muted}
              autoCapitalize="characters"
              style={[styles.input, { minHeight: 42 }]}
            />
          </View>
        )}

        {boxMode === 'custom' && (() => {
          const sx = parseFloat(boxSizeX);
          const sy = parseFloat(boxSizeY);
          const sz = parseFloat(boxSizeZ);
          const validDims = Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz) && sx >= 5 && sx <= 40 && sy >= 5 && sy <= 40 && sz >= 5 && sz <= 40;
          const vol = validDims ? sx * sy * sz : null;
          return (
            <View style={{ gap: 6 }}>
              <Text style={{ color: C.muted, fontSize: 10 }}>BOX CENTER (X, Y, Z IN Å)</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TextInput testID="docking-box-center-x" value={boxCenterX} onChangeText={setBoxCenterX} placeholder="Center X" placeholderTextColor={C.muted} keyboardType="numeric" style={[styles.input, { flex: 1, minHeight: 40 }]} />
                <TextInput testID="docking-box-center-y" value={boxCenterY} onChangeText={setBoxCenterY} placeholder="Center Y" placeholderTextColor={C.muted} keyboardType="numeric" style={[styles.input, { flex: 1, minHeight: 40 }]} />
                <TextInput testID="docking-box-center-z" value={boxCenterZ} onChangeText={setBoxCenterZ} placeholder="Center Z" placeholderTextColor={C.muted} keyboardType="numeric" style={[styles.input, { flex: 1, minHeight: 40 }]} />
              </View>
              <Text style={{ color: C.muted, fontSize: 10 }}>RECTANGULAR BOX SIZE (5–40 Å PER AXIS)</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TextInput testID="docking-box-size-x" value={boxSizeX} onChangeText={setBoxSizeX} placeholder="Size X (22)" placeholderTextColor={C.muted} keyboardType="numeric" style={[styles.input, { flex: 1, minHeight: 40 }]} />
                <TextInput testID="docking-box-size-y" value={boxSizeY} onChangeText={setBoxSizeY} placeholder="Size Y (22)" placeholderTextColor={C.muted} keyboardType="numeric" style={[styles.input, { flex: 1, minHeight: 40 }]} />
                <TextInput testID="docking-box-size-z" value={boxSizeZ} onChangeText={setBoxSizeZ} placeholder="Size Z (22)" placeholderTextColor={C.muted} keyboardType="numeric" style={[styles.input, { flex: 1, minHeight: 40 }]} />
              </View>
              <Text testID="docking-box-volume-status" style={{ color: vol !== null && vol > 27000 ? C.gold : C.muted, fontSize: 11 }}>
                {vol !== null
                  ? `Search-box volume: ${Math.round(vol).toLocaleString()} Å³` + (vol > 27000 ? ' ⚠ Exceeds Vina 27,000 Å³ guideline (consider higher exhaustiveness or tighter box).' : '')
                  : '⚠ Enter independent X, Y, Z sizes between 5 and 40 Å.'}
              </Text>
            </View>
          );
        })()}

        {boxMode === 'receptor_center' && (
          <Text style={{ color: C.gold, fontSize: 11, marginBottom: 4 }}>
            Exploratory mode: centers the Vina search box on the receptor centroid (not a validated binding pocket). If the uploaded ligand is at origin coordinates, it will be placed at the box center.
          </Text>
        )}

        <View style={styles.btnRow}>
          <TouchableOpacity
            testID="docking-prepare-button"
            style={[styles.btnPrimary, (!protText || !ligText || preparing) && { opacity: 0.5 }]}
            disabled={!protText || !ligText || preparing}
            onPress={runPrepare}
            activeOpacity={0.8}
          >
            <Text style={styles.btnPrimaryText}>
              {preparing ? 'Preparing PDBFixer + Meeko…' : 'Prepare Receptor & Ligand'}
            </Text>
          </TouchableOpacity>
        </View>

        {dockError && (
          <View testID="docking-error" style={[styles.noticeBox, { marginTop: 12 }]}>
            <Text style={styles.noticeTxt}>⚠ {dockError.message}</Text>
            {dockError.isAuth && (
              <TouchableOpacity
                style={[styles.btnSecondary, { marginTop: 8, paddingVertical: 6, alignSelf: 'flex-start' }]}
                onPress={() => signOut()}
              >
                <Text style={styles.btnSecondaryText}>Sign out to re-authenticate</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </Card>

      {/* PREPARATION SUMMARY & WARNINGS */}
      {prepResp && (
        <Card testID="docking-prep-summary">
          <View style={styles.resultHeader}>
            <Text style={styles.sectionTitle}>PREPARATION SUMMARY</Text>
            <View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}>
              <Text style={[styles.badgeText, { color: C.accent }]}>SESSION READY</Text>
            </View>
          </View>
          <View style={styles.statsRow}>
            <StatCard label="Chains" value={prepResp.preparation.chains_included.join(',')} color={C.accent} />
            <StatCard label="Ligand Heavy" value={String(prepResp.preparation.ligand_heavy_atom_count)} color={C.gold} />
            <StatCard label="Rot. Bonds" value={String(prepResp.preparation.ligand_rotatable_bonds)} color={C.purple} />
          </View>
          <Text style={{ color: C.text, fontSize: 11, marginBottom: 4 }}>
            Box ({prepResp.box_source}): center [{prepResp.box.center.map(v => v.toFixed(1)).join(', ')}] Å · size [{prepResp.box.size.map(v => v.toFixed(1)).join('×')}] Å
          </Text>
          <Text style={{ color: C.muted, fontSize: 11, marginBottom: 4 }}>
            Receptor pH {prepResp.preparation.receptor_ph} · {prepResp.preparation.waters_removed} waters removed · {prepResp.preparation.missing_atoms_rebuilt} missing atoms rebuilt
          </Text>
          <Text style={{ color: C.text, fontSize: 11, marginBottom: 6 }}>
            Protonation: {prepResp.preparation.ligand_protonation_applied ? `Heuristic pH (${prepResp.preparation.ligand_protonation_ph ?? 7.4})` : 'Preserve Input'}
            {' · '}Charge: {typeof prepResp.preparation.ligand_input_formal_charge === 'number'
              ? `${prepResp.preparation.ligand_input_formal_charge} → ${prepResp.preparation.ligand_formal_charge}`
              : String(prepResp.preparation.ligand_formal_charge)}
          </Text>
          {((prepResp.preparation.retained_cofactors?.length ?? 0) > 0 || (prepResp.preparation.removed_cofactors?.length ?? 0) > 0) && (
            <View style={{ marginBottom: 6 }}>
              {(prepResp.preparation.retained_cofactors?.length ?? 0) > 0 && (
                <Text style={{ color: C.accent, fontSize: 11 }}>
                  Retained cofactors: {prepResp.preparation.retained_cofactors!.join(', ')}
                  {prepResp.preparation.cofactor_template_version ? ` (template v${prepResp.preparation.cofactor_template_version})` : ''}
                </Text>
              )}
              {(prepResp.preparation.removed_cofactors?.length ?? 0) > 0 && (
                <Text style={{ color: C.muted, fontSize: 11 }}>
                  Removed cofactors: {prepResp.preparation.removed_cofactors!.join(', ')}
                </Text>
              )}
              {(prepResp.preparation.retained_cofactors?.length ?? 0) > 0 && (
                <Text style={{ color: C.gold, fontSize: 10, marginTop: 2 }}>
                  Note: Retained cofactors are treated as rigid receptor atoms by AutoDock Vina.
                </Text>
              )}
            </View>
          )}
          {prepResp.preparation.detected_ligands.length > 0 && (
            <Text style={{ color: C.accent, fontSize: 11, marginBottom: 4 }}>
              Detected HETATM ligands in PDB: {prepResp.preparation.detected_ligands.map(l => `${l.resname}(${l.chain_id}:${l.res_seq})`).join(', ')}
            </Text>
          )}
          {prepResp.preparation.warnings.map((w, i) => (
            <Text key={`w-${i}`} style={{ color: C.gold, fontSize: 11, marginTop: 3 }}>⚠ {w}</Text>
          ))}
          {prepResp.preparation.assumptions.map((a, i) => (
            <Text key={`a-${i}`} style={{ color: C.muted, fontSize: 10, marginTop: 2 }}>• {a}</Text>
          ))}
        </Card>
      )}

      {/* 2. INTERACTIVE 3D VIEWER + 6-DOF DRAG-AND-SCORE CONTROLS */}
      {prepResp && (
        <Card>
          <View style={styles.resultHeader}>
            <Text style={styles.sectionTitle}>2. INTERACTIVE 3D VIEWER · {activePoseLabel.toUpperCase()}</Text>
          </View>
          <View style={[styles.btnRow, { marginTop: 0, marginBottom: 10 }]}>
            <TouchableOpacity
              testID="docking-mode-orbit"
              style={[styles.modeBtn, viewerMode === 'orbit' && styles.modeBtnActive]}
              onPress={() => toggleViewerMode('orbit')}
              activeOpacity={0.8}
            >
              <Text style={[styles.modeBtnText, viewerMode === 'orbit' && { color: C.onAccent }]}>Camera Orbit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="docking-mode-drag"
              style={[styles.modeBtn, viewerMode === 'drag' && { backgroundColor: C.gold, borderColor: C.gold }]}
              onPress={() => toggleViewerMode('drag')}
              activeOpacity={0.8}
            >
              <Text style={[styles.modeBtnText, viewerMode === 'drag' && { color: C.onAccent }]}>Drag Ligand</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.webviewContainer, { height: 360 }]}>
            <PlatformWebView
              key={`dock-${prepResp.session_id}`}
              html={buildInteractiveDockingHTML(
                protText,
                prepResp.prepared_ligand_pdbqt || ligText,
                prepResp.prepared_ligand_pdbqt ? 'pdbqt' : (ligFormat === 'mol' ? 'sdf' : ligFormat),
                prepResp.box
              )}
              dockingCommand={viewerCmd}
              onViewerMessage={handleViewerMessage}
              style={styles.webview}
              loadingText="Loading 3D docking viewer…"
            />
          </View>

          {/* Precision 6-DOF Rigid-Body Controls (X/Y/Z Å & Rx/Ry/Rz deg) */}
          <Text style={[styles.sectionTitle, { marginTop: 12 }]}>PRECISION RIGID-BODY TRANSLATION (Å) &amp; ROTATION (°)</Text>
          <View style={{ gap: 6 }}>
            {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
              <View key={axis} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <Text style={{ color: C.accent, fontSize: 11, fontWeight: '700', width: 58 }}>
                  T{axis}: {transform.translation[idx].toFixed(1)}Å
                </Text>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  <TouchableOpacity testID={`docking-translate-${axis.toLowerCase()}-dec`} style={[styles.btnSecondary, { paddingHorizontal: 10, paddingVertical: 5 }]} onPress={() => updateTransformAndScore(p => { const t: [number, number, number] = [...p.translation] as any; t[idx] = Number((t[idx] - 0.5).toFixed(2)); return { ...p, translation: t }; }, true)}>
                    <Text style={styles.btnSecondaryText}>−0.5</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID={`docking-translate-${axis.toLowerCase()}-inc`} style={[styles.btnSecondary, { paddingHorizontal: 10, paddingVertical: 5 }]} onPress={() => updateTransformAndScore(p => { const t: [number, number, number] = [...p.translation] as any; t[idx] = Number((t[idx] + 0.5).toFixed(2)); return { ...p, translation: t }; }, true)}>
                    <Text style={styles.btnSecondaryText}>+0.5</Text>
                  </TouchableOpacity>
                </View>
                <Text style={{ color: C.gold, fontSize: 11, fontWeight: '700', width: 58, textAlign: 'right' }}>
                  R{axis}: {transform.rotation_euler_deg[idx].toFixed(0)}°
                </Text>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  <TouchableOpacity testID={`docking-rotate-${axis.toLowerCase()}-dec`} style={[styles.btnSecondary, { paddingHorizontal: 10, paddingVertical: 5 }]} onPress={() => updateTransformAndScore(p => { const r: [number, number, number] = [...p.rotation_euler_deg] as any; r[idx] = (r[idx] - 15 + 360) % 360; return { ...p, rotation_euler_deg: r }; }, true)}>
                    <Text style={styles.btnSecondaryText}>−15°</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID={`docking-rotate-${axis.toLowerCase()}-inc`} style={[styles.btnSecondary, { paddingHorizontal: 10, paddingVertical: 5 }]} onPress={() => updateTransformAndScore(p => { const r: [number, number, number] = [...p.rotation_euler_deg] as any; r[idx] = (r[idx] + 15) % 360; return { ...p, rotation_euler_deg: r }; }, true)}>
                    <Text style={styles.btnSecondaryText}>+15°</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.btnRow}>
            <TouchableOpacity testID="docking-reset-pose-button" style={[styles.btnSecondary, { flex: 1, paddingVertical: 9, alignItems: 'center' }]} onPress={resetPose}>
              <Text style={styles.btnSecondaryText}>⏮ Reset Pose</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="docking-save-pose-button"
              style={[styles.btnSecondary, { flex: 1, paddingVertical: 9, alignItems: 'center', borderColor: C.accent }]}
              onPress={saveCurrentManualPose}
              disabled={!scoreResp?.transformed_pdbqt}
            >
              <Text style={[styles.btnSecondaryText, { color: C.accent }]}>Save Pose</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="docking-reset-camera-button"
              style={[styles.btnSecondary, { paddingHorizontal: 12, paddingVertical: 9 }]}
              onPress={() => sendViewerCmd({ action: 'RESET_CAMERA' })}
            >
              <Text style={styles.btnSecondaryText}>Reset View</Text>
            </TouchableOpacity>
          </View>
        </Card>
      )}

      {/* 3. LIVE VINA SCORE & SEPARATE INTERACTION ANALYSIS */}
      {prepResp && (
        <Card>
          <View style={styles.resultHeader}>
            <Text style={styles.sectionTitle}>3. LIVE AUTODOCK VINA SCORE</Text>
            <View style={[styles.badge, {
              backgroundColor: scoreStatus === 'scoring' ? 'rgba(249,168,37,0.15)' : scoreStatus === 'error' ? '#ff6b6b22' : C.accentDim,
              borderColor: scoreStatus === 'scoring' ? C.gold : scoreStatus === 'error' ? C.warn : C.accent,
            }]}>
              <Text style={[styles.badgeText, {
                color: scoreStatus === 'scoring' ? C.gold : scoreStatus === 'error' ? C.warn : C.accent,
              }]}>
                {scoreStatus === 'scoring' ? 'SCORING…' : scoreStatus === 'error' ? 'ERROR' : scoreResp ? `UP-TO-DATE (#${scoreResp.pose_seq})` : 'READY'}
              </Text>
            </View>
          </View>

          {scoreError && (
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.errorText, { marginBottom: 8 }]}>⚠ {scoreError}</Text>
              <TouchableOpacity
                testID="docking-retry-score-button"
                style={[styles.btnSecondary, { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 7, borderColor: C.accent }]}
                onPress={() => {
                  if (!prepResp) return;
                  triggerLiveScore(prepResp.session_id, transformRef.current, basePoseRef.current, true);
                }}
              >
                <Text style={[styles.btnSecondaryText, { color: C.accent }]}>↻ Retry Score</Text>
              </TouchableOpacity>
            </View>
          )}

          {(scoreStatus === 'scoring' || (isScoreStale && scoreStatus !== 'error')) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <ActivityIndicator size="small" color={C.gold} />
              <Text style={{ color: C.gold, fontSize: 12 }}>
                Scoring {activePoseLabel} with AutoDock Vina…
              </Text>
            </View>
          )}

          {scoreResp && scoreStatus === 'ready' && !isScoreStale && (
            <>
              <View style={styles.statsRow}>
                <StatCard label="Vina Total" value={`${scoreResp.vina_score.total_kcal_mol.toFixed(2)}`} color={scoreResp.vina_score.total_kcal_mol < 0 ? C.accent : C.warn} />
                <StatCard label="Lig Inter" value={`${scoreResp.vina_score.lig_inter_kcal_mol.toFixed(2)}`} color={C.purple} />
                <StatCard label="Torsions" value={`${scoreResp.vina_score.torsions_kcal_mol.toFixed(2)}`} color={C.gold} />
              </View>
              <Text style={{ color: C.muted, fontSize: 10, marginBottom: 8 }}>
                Units: kcal/mol (manual_raw) · Latency: {scoreResp.latency_ms.toFixed(1)} ms · Centroid: [{scoreResp.ligand_centroid.map(v => v.toFixed(1)).join(', ')}] Å
                {typeof scoreResp.nearest_receptor_atom_angstrom === 'number'
                  ? ` · Nearest receptor atom: ${scoreResp.nearest_receptor_atom_angstrom.toFixed(2)} Å`
                  : ''}
              </Text>
              {scoreResp.warnings.map((w, i) => (
                <Text key={`sw-${i}`} style={{ color: C.gold, fontSize: 11, marginBottom: 6 }}>⚠ {w}</Text>
              ))}

              <Text style={[styles.sectionTitle, { marginTop: 8 }]}>INTERACTION ANALYSIS (SEPARATE FROM VINA SCORE)</Text>
              <View style={styles.statsRow}>
                <StatCard label="H-Bonds" value={String(scoreResp.interactions.hydrogen_bonds)} color={C.accent} />
                <StatCard label="Hydroph." value={String(scoreResp.interactions.hydrophobic_contacts)} color={C.green} />
                <StatCard label="Salt Br." value={String(scoreResp.interactions.salt_bridges)} color={C.purple} />
                <StatCard label="Clashes" value={String(scoreResp.interactions.steric_clashes)} color={scoreResp.interactions.steric_clashes > 0 ? C.warn : C.muted} />
              </View>
              <Text style={{ color: C.muted, fontSize: 10, marginBottom: 8 }}>
                {scoreResp.interactions.note}
              </Text>
            </>
          )}

          {/* Local Optimization (/optimize) */}
          <View style={styles.btnRow}>
            <TouchableOpacity
              testID="docking-optimize-button"
              style={[styles.btnPrimary, { backgroundColor: C.purple }, optimizing && { opacity: 0.5 }]}
              onPress={runLocalOptimize}
              disabled={optimizing || isDockingActive}
              activeOpacity={0.8}
            >
              <Text style={styles.btnPrimaryText}>
                {optimizing ? 'Optimizing Pose (BFGS)…' : 'Local Optimize Pose'}
              </Text>
            </TouchableOpacity>
          </View>

          {optCandidate && (
            <View style={[styles.monoBox, { marginTop: 12, borderColor: C.purple }]}>
              <Text style={{ color: C.purple, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>
                LOCAL OPTIMIZATION PREVIEW (MANUAL POSE PRESERVED)
              </Text>
              <Text style={{ color: C.text, fontSize: 12 }}>
                Before (Manual): {optCandidate.manual_before_score.total_kcal_mol.toFixed(3)} kcal/mol → After (Optimized): {optCandidate.optimized_score.total_kcal_mol.toFixed(3)} kcal/mol ({optCandidate.latency_ms.toFixed(1)} ms)
              </Text>
              <View style={styles.btnRow}>
                <TouchableOpacity testID="docking-accept-optimized-button" style={[styles.btnPrimary, { paddingVertical: 8 }]} onPress={acceptOptimizedPose}>
                  <Text style={styles.btnPrimaryText}>✓ Accept Optimized</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="docking-reject-optimized-button" style={[styles.btnSecondary, { paddingVertical: 8 }]} onPress={rejectOptimizedPose}>
                  <Text style={styles.btnSecondaryText}>✕ Keep Manual</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={[styles.noticeBox, { marginTop: 12 }]}>
            <Text style={styles.noticeTxt}>{prepResp.disclaimer}</Text>
          </View>
        </Card>
      )}

      {/* 4. AUTOMATIC DOCKING (/run) & RANKED POSES */}
      {prepResp && (
        <Card>
          <View style={styles.resultHeader}>
            <Text style={styles.sectionTitle}>4. AUTOMATIC VINA DOCKING</Text>
            {dockJob && (
              <View style={[styles.badge, { borderColor: pollStoppedJobId ? C.warn : dockJob.status === 'completed' ? C.accent : dockJob.status === 'failed' ? C.warn : C.gold }]}>
                <Text style={[styles.badgeText, { color: pollStoppedJobId ? C.warn : dockJob.status === 'completed' ? C.accent : dockJob.status === 'failed' ? C.warn : C.gold }]}>
                  {pollStoppedJobId ? 'POLL PAUSED' : dockJob.status.toUpperCase()}
                </Text>
              </View>
            )}
          </View>
          {pollError && (
            <View style={{ marginBottom: 10 }}>
              <Text style={[styles.errorText, { marginBottom: 6 }]}>⚠ {pollError}</Text>
              {pollStoppedJobId && (
                <TouchableOpacity
                  testID="docking-resume-poll-button"
                  style={[styles.btnSecondary, { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 7, borderColor: C.accent }]}
                  onPress={() => startJobPolling(pollStoppedJobId)}
                >
                  <Text style={[styles.btnSecondaryText, { color: C.accent }]}>↻ Resume Status Check</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            {([4, 8, 12] as const).map(ex => (
              <TouchableOpacity
                key={ex}
                testID={`docking-exhaustiveness-${ex}`}
                style={[styles.modeBtn, exhaustiveness === ex && styles.modeBtnActive]}
                onPress={() => setExhaustiveness(ex)}
                disabled={isDockingActive}
              >
                <Text style={[styles.modeBtnText, exhaustiveness === ex && { color: C.onAccent }]}>Exh {ex}</Text>
              </TouchableOpacity>
            ))}
            {([5, 9] as const).map(np => (
              <TouchableOpacity
                key={np}
                testID={`docking-nposes-${np}`}
                style={[styles.modeBtn, nPoses === np && { backgroundColor: C.gold, borderColor: C.gold }]}
                onPress={() => setNPoses(np)}
                disabled={isDockingActive}
              >
                <Text style={[styles.modeBtnText, nPoses === np && { color: C.onAccent }]}>{np} Poses</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.btnRow}>
            <TouchableOpacity
              testID="docking-run-autodock-button"
              style={[styles.btnPrimary, isDockingActive && { opacity: 0.5 }]}
              onPress={runAutoDock}
              disabled={isDockingActive}
              activeOpacity={0.8}
            >
              <Text style={styles.btnPrimaryText}>
                {isDockingActive ? `Docking (${dockJob?.status})…` : 'Run Automatic Docking'}
              </Text>
            </TouchableOpacity>
            {isDockingActive && (
              <TouchableOpacity testID="docking-cancel-autodock-button" style={styles.btnSecondary} onPress={cancelAutoDock} activeOpacity={0.8}>
                <Text style={styles.btnSecondaryText}>Cancel</Text>
              </TouchableOpacity>
            )}
          </View>

          {dockJob?.error && <Text style={[styles.errorText, { marginTop: 8 }]}>⚠ {dockJob.error}</Text>}

          {dockJob?.status === 'completed' && dockJob.poses.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.sectionTitle}>
                AUTO-DOCKED POSES ({dockJob.poses.length} · {dockJob.runtime_seconds?.toFixed(2)}s)
              </Text>
              {dockJob.poses.map((pose: DockedPose) => (
                <View key={pose.rank} style={[styles.monoBox, { marginBottom: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.accent, fontSize: 12, fontWeight: '700' }}>
                      Pose #{pose.rank} · {pose.affinity_kcal_mol.toFixed(3)} kcal/mol
                    </Text>
                    <Text style={{ color: C.muted, fontSize: 10 }}>
                      RMSD l.b./u.b.: {pose.rmsd_lb_angstrom.toFixed(2)} / {pose.rmsd_ub_angstrom.toFixed(2)} Å
                    </Text>
                  </View>
                  <TouchableOpacity
                    testID={`docking-pose-load-drag-${pose.rank}`}
                    style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 10, borderColor: C.accent }]}
                    onPress={() => loadPoseIntoInteractiveViewer(pose.pdbqt, `Auto-Docked Pose #${pose.rank}`)}
                  >
                    <Text style={[styles.btnSecondaryText, { color: C.accent, fontSize: 11 }]}>Load &amp; Drag</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {savedPoses.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.sectionTitle}>SAVED MANUAL &amp; OPTIMIZED POSES ({savedPoses.length})</Text>
              {savedPoses.map(sp => (
                <View key={sp.id} style={[styles.monoBox, { marginBottom: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: sp.source === 'optimized' ? C.purple : C.gold, fontSize: 12, fontWeight: '700' }}>
                      {sp.label} · {sp.affinity.toFixed(3)} kcal/mol
                    </Text>
                    <Text style={{ color: C.muted, fontSize: 10 }}>
                      {sp.source.toUpperCase()} · H-Bonds: {sp.hbonds} · Clashes: {sp.clashes}
                    </Text>
                  </View>
                  <TouchableOpacity
                    testID={`docking-saved-pose-load-${sp.id}`}
                    style={[styles.btnSecondary, { paddingVertical: 6, paddingHorizontal: 10 }]}
                    onPress={() => loadPoseIntoInteractiveViewer(sp.pdbqt, sp.label)}
                  >
                    <Text style={[styles.btnSecondaryText, { fontSize: 11 }]}>Load</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </Card>
      )}
    </ScrollView>
  );
}

const COMMON_MOTIFS = [
  { name: 'TATA Box', pattern: 'TATAAA', desc: 'Core promoter element' },
  { name: 'Kozak', pattern: 'GCCACCATG', desc: 'Translation start signal' },
  { name: 'Shine-Dalgarno', pattern: 'AGGAGG', desc: 'Prokaryotic ribosome binding' },
  { name: 'CpG Island', pattern: 'CG', desc: 'Methylation site' },
  { name: 'Pribnow Box', pattern: 'TATAAT', desc: 'Prokaryotic -10 element' },
  { name: 'Poly-A Signal', pattern: 'AATAAA', desc: "mRNA 3' processing signal" },
  { name: 'EcoRI Site', pattern: 'GAATTC', desc: 'Restriction enzyme site' },
  { name: 'BamHI Site', pattern: 'GGATCC', desc: 'Restriction enzyme site' },
  { name: 'SP1 Site', pattern: 'GGGCGG', desc: 'Transcription factor binding' },
  { name: 'AP1 Site', pattern: 'TGACTCA', desc: 'Transcription factor binding' },
];

interface MotifHit { position: number; match: string; frame?: string; }

const IUPAC_BASES: Record<string, string> = {
  A: 'A', T: 'T', G: 'G', C: 'C',
  R: 'AG', Y: 'CT', S: 'GC', W: 'AT', K: 'GT', M: 'AC',
  B: 'CGT', D: 'AGT', H: 'ACT', V: 'ACG', N: 'ATGC',
};

function findMotif(seq: string, pattern: string, allowMM: boolean): MotifHit[] {
  const hits: MotifHit[] = [];
  const s = seq.toUpperCase(), p = pattern.toUpperCase();
  if (!s || !p || p.length > s.length) return hits;
  for (let i = 0; i <= s.length - p.length; i++) {
    const sub = s.slice(i, i + p.length);
    let mm = 0;
    for (let k = 0; k < p.length; k++) {
      const allowed = IUPAC_BASES[p[k]];
      if (!allowed || !allowed.includes(sub[k])) mm++;
    }
    if (mm === 0) { hits.push({ position: i + 1, match: sub }); }
    else if (allowMM && p.length >= 6 && mm === 1) { hits.push({ position: i + 1, match: sub, frame: '1MM' }); }
  }
  return hits;
}

function MotifTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seq, setSeq] = useState('');
  const [err, setErr] = useState('');
  const [customPattern, setCustomPattern] = useState('');
  const [patternErr, setPatternErr] = useState('');
  const [results, setResults] = useState<{ name: string; pattern: string; desc: string; hits: MotifHit[]; rc_hits: MotifHit[] }[] | null>(null);
  const [allowMismatch, setAllowMismatch] = useState(false);
  const { anim, run } = useFade();

  const search = () => {
    const t = seq.trim();
    if (!t) { setErr('Please enter a DNA sequence'); return; }
    if (!validate(t)) { setErr('Only A, T, G, C'); return; }
    setErr('');
    const s = cleanSeq(t);
    if (s.length < 4) { setErr('Sequence too short after cleaning'); return; }
    const rcSeq = s.split('').map(b => COMP[b]).join('').split('').reverse().join('');
    const motifs = [...COMMON_MOTIFS];
    if (customPattern.trim()) {
      const cp = customPattern.trim().replace(/\s+/g, '').toUpperCase();
      if (!/^[ATGCNRYMKSWHBVD]+$/i.test(cp)) { setPatternErr('Invalid pattern characters'); return; }
      setPatternErr('');
      motifs.push({ name: 'Custom Pattern', pattern: cp, desc: 'User-defined IUPAC motif' });
    } else {
      setPatternErr('');
    }
    const found = motifs.map(m => ({ ...m, hits: findMotif(s, m.pattern, allowMismatch), rc_hits: findMotif(rcSeq, m.pattern, allowMismatch) })).filter(m => m.hits.length > 0 || m.rc_hits.length > 0);
    setResults(found);
    const totalHits = found.reduce((acc, m) => acc + m.hits.length + m.rc_hits.length, 0);
    publishToolContext('motif', {
      status: 'ready',
      data: {
        kind: 'generic',
        summary: {
          headline: `${found.length} motif${found.length === 1 ? '' : 's'} (${totalHits} hits)`,
          seqLength: s.length,
          matchedMotifs: found.length,
          totalHits,
          allowMismatch,
          topMotif: found[0]?.name ?? null,
          matchedList: found.slice(0, 6).map(m => `${m.name} (+:${m.hits.length}, -:${m.rc_hits.length})`),
        },
        warnings: [],
        activeError: null,
      },
    });
    run();
  };

  const clear = () => { setSeq(''); setCustomPattern(''); setResults(null); setErr(''); setPatternErr(''); };
  const doExport = () => { if (!results) return; exportCSV('motif_results.csv', ['Motif', 'Pattern', 'Description', 'Strand', 'Position', 'Match', 'Mismatch'], results.flatMap(r => [...r.hits.map(h => [r.name, r.pattern, r.desc, '+', h.position, h.match, h.frame ?? '0']), ...r.rc_hits.map(h => [r.name, r.pattern, r.desc, '-', h.position, h.match, h.frame ?? '0'])])); };

  function SeqHighlight({ seq, hits }: { seq: string; hits: MotifHit[] }) {
    const hitPositions = new Set(hits.flatMap(h => Array.from({ length: h.match.length }, (_, i) => h.position - 1 + i)));
    return (<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.monoBox}><Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{seq.slice(0, 300).split('').map((c, i) => (<Text key={i} style={{ color: hitPositions.has(i) ? C.warn : C.accent }}>{c}</Text>))}{seq.length > 300 && <Text style={{ color: C.muted }}>…</Text>}</Text></ScrollView>);
  }

  return (<ToolWithInsights testID="motif-insights-panel" insight={buildMotifInsights(results)}>
    <Card>
      <Pill label="MOTIF FINDER" />
      <Text style={styles.cardTitle}>Motif & Pattern Search</Text>
      <Text style={styles.cardDesc}>Scans DNA (A, T, G, C) for 10 common biological motifs plus any custom IUPAC pattern (R, Y, S, W, K, M, B, D, H, V, N). Searches both + and − strands.</Text>
      <SequenceTypeSelector value="DNA" options={['DNA']} onChange={() => {}} testIDPrefix="motif-seqtype" note="DNA + IUPAC motifs" />
      <SequenceFileUpload
        testIDPrefix="motif-upload"
        allowedTypes={['DNA']}
        onApplyRecord={({ sequence }) => {
          setSeq(sequence);
          setResults(null);
          setErr(sequence && !validate(sequence) ? 'Only A, T, G, C' : '');
        }}
        onClear={clear}
      />
      <SeqInput testID="motif-sequence-input" errorTestID="motif-error" seqType="DNA" value={seq} onChange={v => { setSeq(v); setErr(v && !validate(v) ? 'Only A, T, G, C' : ''); }} error={err} />
      <Text style={[styles.inputLabel, { marginTop: 12 }]}>CUSTOM PATTERN (optional)</Text>
      <TextInput testID="motif-pattern-input" value={customPattern} onChangeText={v => { setCustomPattern(v); setPatternErr(''); }}
        placeholder="e.g. ATGCCC or TATAAA…" placeholderTextColor={C.muted} autoCapitalize="characters"
        style={[styles.input, { minHeight: 44 }, patternErr ? styles.inputError : null]} />
      {patternErr ? <Text testID="motif-pattern-error" style={styles.errorText}>{patternErr}</Text> : null}
      <TouchableOpacity testID="motif-mismatch-toggle" style={styles.toggleRow} onPress={() => setAllowMismatch(!allowMismatch)} activeOpacity={0.8}>
        <View style={[styles.toggleBox, allowMismatch && { backgroundColor: C.accent, borderColor: C.accent }]}>
          {allowMismatch && <Text style={{ color: C.onAccent, fontSize: 12, fontWeight: '800' }}>✓</Text>}
        </View>
        <Text style={styles.toggleLabel}>Allow 1 mismatch (fuzzy matching, patterns ≥ 6 bp)</Text>
      </TouchableOpacity>
      <View style={styles.btnRow}><Btn testID="motif-search-button" title="Search Motifs" onPress={search} /><ClearBtn testID="motif-clear-button" onPress={clear} /></View>
    </Card>
    <Card>
      <Text style={styles.resultTitle}>Common Motifs Reference</Text>
      {COMMON_MOTIFS.map((m, i) => (<View key={i} style={[styles.enzymeRow, i === COMMON_MOTIFS.length - 1 && { borderBottomWidth: 0 }]}><View><Text style={styles.enzymeName}>{m.name}</Text><Text style={styles.cardDesc}>{m.desc}</Text></View><TouchableOpacity testID={`motif-preset-${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`} onPress={() => setCustomPattern(m.pattern)} style={[styles.typeBadge, { borderColor: C.accent }]}><Text style={[styles.typeBadgeText, { color: C.accent, fontFamily: 'monospace' }]}>{m.pattern}</Text></TouchableOpacity></View>))}
    </Card>
    {results !== null && (<Animated.View style={{ opacity: anim }}>
      <Card testID="motif-result">
        <View style={styles.resultHeader}><Text style={styles.resultTitle}>Search Results</Text><View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}><Text style={[styles.badgeText, { color: C.accent }]}>{results.length} motif{results.length !== 1 ? 's' : ''} found</Text></View></View>
        {results.length === 0 ? (
          <Text style={styles.cardDesc}>No motifs found in this sequence.</Text>
        ) : (
          results.map((r, i) => (
            <View
              key={i}
              style={[styles.motifSection, i > 0 && { marginTop: 16 }]}
            >
              <View style={styles.resultHeader}>
                <View>
                  <Text style={styles.enzymeName}>{r.name}</Text>
                  <Text style={[styles.cardDesc, { marginBottom: 0, fontSize: 11 }]}>
                    {r.desc}
                  </Text>
                </View>
                <View style={[styles.typeBadge, { borderColor: C.accent }]}>
                  <Text style={[styles.typeBadgeText, { color: C.accent, fontFamily: 'monospace' }]}>
                    {r.pattern}
                  </Text>
                </View>
              </View>

              {r.hits.length > 0 && (
                <View>
                  <Text style={[styles.inputLabel, { color: C.green }]}>
                    + STRAND ({r.hits.length} hit{r.hits.length !== 1 ? 's' : ''})
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {r.hits.slice(0, 12).map((h, j) => (
                      <View
                        key={j}
                        style={[styles.hitTag, h.frame ? { borderColor: C.gold } : {}]}
                      >
                        <Text style={[styles.hitTagText, h.frame ? { color: C.gold } : {}]}>
                          pos {h.position}{h.frame ? ' (' + h.frame + ')' : ''}
                        </Text>
                      </View>
                    ))}
                    {r.hits.length > 12 && (
                      <View style={styles.hitTag}>
                        <Text style={styles.hitTagText}>+{r.hits.length - 12} more</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {r.rc_hits.length > 0 && (
                <View>
                  <Text style={[styles.inputLabel, { color: C.warn }]}>
                    - STRAND ({r.rc_hits.length} hit{r.rc_hits.length !== 1 ? 's' : ''} · 5'→3' rev-comp)
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {r.rc_hits.slice(0, 12).map((h, j) => (
                      <View
                        key={j}
                        style={[styles.hitTag, { borderColor: C.warn + '88' }]}
                      >
                        <Text style={[styles.hitTagText, { color: C.warn }]}>
                          pos {h.position}{h.frame ? ' (' + h.frame + ')' : ''}
                        </Text>
                      </View>
                    ))}
                    {r.rc_hits.length > 12 && (
                      <View style={styles.hitTag}>
                        <Text style={styles.hitTagText}>+{r.rc_hits.length - 12} more</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>
          ))
        )}
        {results.length > 0 && <View style={{ marginTop: 14 }}><ExportBtn testID="motif-export-button" onPress={doExport} /></View>}
      </Card>
      {results.length > 0 && cleanSeq(seq).length <= 500 && (<Card><Text style={styles.resultTitle}>Sequence Map (first 300 bp)</Text><Text style={[styles.cardDesc, { marginBottom: 8 }]}>Highlighted positions show + strand motif hits</Text><SeqHighlight seq={cleanSeq(seq)} hits={results.flatMap(r => r.hits)} /></Card>)}
    </Animated.View>)}
  </ToolWithInsights>);
}

interface PhyloEntry { id: string; sequence: string; }
interface PhyloNode { id: string; left?: PhyloNode; right?: PhyloNode; distance: number; leftBranch?: number; rightBranch?: number; isLeaf: boolean; }

const cleanAlignedSeq = (s: string) => s.toUpperCase().replace(/\s+/g, '');
const validateAligned = (s: string) => /^[ATGCatgc\-\s]*$/.test(s);

function hammingDistance(a: string, b: string): number {
  if (!a.length || !b.length) throw new Error('Sequences must not be empty.');
  if (a.length !== b.length) throw new Error(`Aligned sequences must have equal length (${a.length} vs ${b.length}).`);
  let diff = 0, compared = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '-' && b[i] === '-') continue;
    compared++;
    if (a[i] !== b[i]) diff++;
  }
  return compared === 0 ? 0 : diff / compared;
}

function buildUPGMA(entries: PhyloEntry[], seqType: 'DNA' | 'RNA' | 'Protein' = 'DNA'): PhyloNode {
  if (entries.length === 0) throw new Error('At least 1 sequence required.');
  const ids = new Set<string>();
  const isValidAligned = (s: string) =>
    seqType === 'DNA'
      ? validateAligned(s)
      : seqType === 'RNA'
        ? /^[AUGCaugc\-\s]*$/.test(s)
        : /^[ACDEFGHIKLMNPQRSTVWYacdefghiklmnpqrstvwy\-\s]*$/.test(s);
  const cleaned = entries.map(e => {
    const id = e.id.trim();
    if (!id) throw new Error('Sequence ID cannot be empty.');
    if (ids.has(id)) throw new Error(`Duplicate sequence name: ${id}`);
    ids.add(id);
    if (!isValidAligned(e.sequence)) {
      throw new Error(
        seqType === 'DNA'
          ? `Invalid characters in "${id}": only A, T, G, C, and - gap characters are allowed.`
          : seqType === 'RNA'
            ? `Invalid characters in "${id}": only A, U, G, C, and - gap characters are allowed.`
            : `Invalid characters in "${id}": only standard amino acid symbols and - gap characters are allowed.`
      );
    }
    return { id, sequence: cleanAlignedSeq(e.sequence) };
  });
  const refLen = cleaned[0].sequence.length;
  if (refLen === 0) throw new Error('Sequences must not be empty.');
  for (const c of cleaned) {
    if (c.sequence.length !== refLen) {
      throw new Error(`All sequences must be pre-aligned with equal length (expected ${refLen} bp, got ${c.sequence.length} bp for ${c.id}).`);
    }
  }
  if (cleaned.length === 1) return { id: cleaned[0].id, distance: 0, isLeaf: true };
  const n = cleaned.length;
  const dist: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j ? 0 : hammingDistance(cleaned[i].sequence, cleaned[j].sequence)));
  const nodes: PhyloNode[] = cleaned.map(e => ({ id: e.id, distance: 0, isLeaf: true }));
  const sizes: number[] = new Array(n).fill(1);
  const active = new Set(Array.from({ length: n }, (_, i) => i));
  while (active.size > 1) {
    let minD = Infinity, minI = -1, minJ = -1;
    const arr = [...active];
    for (let a = 0; a < arr.length; a++)for (let b = a + 1; b < arr.length; b++) { if (dist[arr[a]][arr[b]] < minD) { minD = dist[arr[a]][arr[b]]; minI = arr[a]; minJ = arr[b]; } }
    const height = minD / 2;
    const leftNode = nodes[minI], rightNode = nodes[minJ];
    const newNode: PhyloNode = {
      id: `(${leftNode.id},${rightNode.id})`,
      left: leftNode,
      right: rightNode,
      distance: height,
      leftBranch: Math.max(0, height - leftNode.distance),
      rightBranch: Math.max(0, height - rightNode.distance),
      isLeaf: false,
    };
    const newSize = sizes[minI] + sizes[minJ];
    for (const k of active) { if (k === minI || k === minJ) continue; dist[minI][k] = dist[k][minI] = (dist[minI][k] * sizes[minI] + dist[minJ][k] * sizes[minJ]) / newSize; }
    nodes[minI] = newNode; sizes[minI] = newSize; active.delete(minJ);
  }
  return nodes[[...active][0]];
}

function toNewick(node: PhyloNode): string {
  function fmt(n: PhyloNode): string {
    if (n.isLeaf) return n.id.replace(/[:(),;\s]+/g, '_');
    const l = n.left ? `${fmt(n.left)}:${(n.leftBranch ?? Math.max(0, n.distance - (n.left.distance ?? 0))).toFixed(4)}` : '';
    const r = n.right ? `${fmt(n.right)}:${(n.rightBranch ?? Math.max(0, n.distance - (n.right.distance ?? 0))).toFixed(4)}` : '';
    return `(${l},${r})`;
  }
  return `${fmt(node)};`;
}

function renderTreeLines(node: PhyloNode, prefix: string = '', isLast: boolean = true): string[] {
  const lines: string[] = [];
  const connector = isLast ? '└── ' : '├── ';
  const label = node.isLeaf ? node.id : `[${node.distance.toFixed(3)}]`;
  lines.push(prefix + connector + label);
  if (!node.isLeaf) {
    const childPrefix = prefix + (isLast ? '    ' : '│   ');
    if (node.left) lines.push(...renderTreeLines(node.left, childPrefix, false));
    if (node.right) lines.push(...renderTreeLines(node.right, childPrefix, true));
  }
  return lines;
}

function PhyloTab() {
  const { publishToolContext } = useBioAnalyzerContext();
  const [seqType, setSeqType] = useState<SequenceType>('DNA');
  const [entries, setEntries] = useState<PhyloEntry[]>([]);
  const [manual, setManual] = useState('');
  const [manualId, setManualId] = useState('');
  const [manualErr, setManualErr] = useState('');
  const [tree, setTree] = useState<PhyloNode | null>(null);
  const [loading, setLoading] = useState(false);
  const { anim, run } = useFade();

  const onSelectType = (next: SequenceType) => {
    setSeqType(next);
    setEntries([]);
    setTree(null);
    setManualErr(getSequenceValidationError(manual, next, true));
  };

  const pickFasta = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const content = await readFileAsText(res.assets[0].uri);
      const allSeqs = parseFasta(content);
      const seqs = allSeqs.length > 0 ? allSeqs : [];
      if (seqs.length < 2) { showAlert('Error', 'Need at least 2 sequences in FASTA file. Found: ' + allSeqs.length); return; }
      const invalidSeq = seqs.find(s => !validateSequenceByType(s.sequence, seqType, true));
      if (invalidSeq) {
        showAlert('Invalid Sequences', `Sequence "${invalidSeq.id}" is invalid for ${seqType}. ${SEQUENCE_TYPE_META[seqType].alignedInvalidError}`);
        return;
      }
      setEntries(seqs.slice(0, 20).map(s => ({ id: s.id, sequence: cleanSequenceByType(s.sequence, seqType, true) }))); setTree(null);
    } catch { showAlert('Error', 'Could not read file.'); }
  };
  const addManual = () => {
    const id = manualId.trim() || `Seq${entries.length + 1}`;
    const s = manual.trim();
    if (!s) {
      if (seqType === 'DNA') { setManualErr('Enter an aligned DNA sequence'); } else { setManualErr(`Enter an aligned ${seqType} sequence`); }
      return;
    }
    if (!validateSequenceByType(s, seqType, true)) { setManualErr(SEQUENCE_TYPE_META[seqType].alignedInvalidError); return; }
    const cleaned = cleanSequenceByType(s, seqType, true);
    if (entries.some(e => e.id === id)) { setManualErr(`Duplicate label "${id}" — use a unique name`); return; }
    if (entries.length > 0 && cleaned.length !== entries[0].sequence.length) { setManualErr(`Must match aligned length (${entries[0].sequence.length} ${SEQUENCE_TYPE_META[seqType].unit})`); return; }
    setManualErr(''); setEntries(prev => [...prev, { id, sequence: cleaned }]); setManual(''); setManualId(''); setTree(null);
  };
  const buildTree = () => {
    if (entries.length < 2) { showAlert('Error', 'Need at least 2 sequences to build a tree.'); return; }
    setLoading(true);
    setTimeout(() => {
      try {
        const t = buildUPGMA(entries, seqType);
        setTree(t);
        publishToolContext('phylo', {
          status: 'ready',
          data: {
            kind: 'generic',
            summary: {
              headline: `${seqType} UPGMA · ${entries.length} taxa`,
              seqType,
              taxaCount: entries.length,
              alignedLength: entries[0]?.sequence.length ?? 0,
              taxaIds: entries.slice(0, 10).map(e => e.id),
              newick: toNewick(t).slice(0, 240),
            },
            warnings: [],
            activeError: null,
          },
        });
        run();
      } catch (e: any) { showAlert('Error', e?.message || 'Could not build tree.'); }
      setLoading(false);
    }, 100);
  };
  const doExport = () => {
    if (!tree) return;
    const lines = renderTreeLines(tree);
    const nwk = toNewick(tree);
    const matrix = entries.map((a) => entries.map((_b, j) => hammingDistance(cleanAlignedSeq(a.sequence), cleanAlignedSeq(entries[j].sequence)).toFixed(4)));
    exportText('phylo_tree.txt', `Phylogenetic Tree (UPGMA, Hamming distance — ultrametric/equal-rate assumption)\nBuilt from ${entries.length} aligned sequences\n\nNewick:\n${nwk}\n\nASCII Tree:\n${lines.join('\n')}\n\nDistance Matrix:\n\t${entries.map(e => e.id).join('\t')}\n${entries.map((a, i) => `${a.id}\t${matrix[i].join('\t')}`).join('\n')}`);
  };

  function TreeNode({ node, depth = 0 }: { node: PhyloNode; depth?: number }) {
    const barW = Math.max(4, Math.round((1 - node.distance) * 80));
    const barColor = `rgb(${CHAIN_COLORS[depth % CHAIN_COLORS.length].map(v => Math.round(v * 255)).join(',')})`;
    return (<View style={{ marginLeft: depth * 16 }}>
      {node.isLeaf ? (<View style={styles.treeLeaf}><View style={[styles.treeBar, { width: barW, backgroundColor: barColor }]} /><Text style={styles.treeLeafLabel}>{node.id}</Text></View>) :
        (<View><Text style={styles.treeBranch}>┬ d={node.distance.toFixed(3)}</Text>{node.left && <TreeNode node={node.left} depth={depth + 1} />}{node.right && <TreeNode node={node.right} depth={depth + 1} />}</View>)}
    </View>);
  }

  function DistMatrix() {
    if (entries.length < 2) return null;
    const n = Math.min(entries.length, 8); const sub = entries.slice(0, n);
    return (<View><SectionTitle t="DISTANCE MATRIX (first 8 sequences)" /><ScrollView horizontal showsHorizontalScrollIndicator><View>
      <View style={{ flexDirection: 'row', marginLeft: 72 }}>{sub.map((e, j) => <Text key={j} style={[styles.matCell, { color: C.muted, fontSize: 9 }]} numberOfLines={1}>{e.id.slice(0, 5)}</Text>)}</View>
      {sub.map((a, i) => (<View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[styles.matCell, { color: C.muted, fontSize: 9, width: 72 }]} numberOfLines={1}>{a.id.slice(0, 8)}</Text>
        {sub.map((_b, j) => { const d = hammingDistance(cleanAlignedSeq(a.sequence), cleanAlignedSeq(entries[j].sequence)); const col = i === j ? C.accentDim : `rgba(0,229,192,${(1 - d).toFixed(2)})`; return (<View key={j} style={[styles.matCell, { backgroundColor: col }]}><Text style={{ fontSize: 9, color: i === j ? C.accent : C.bg, fontWeight: '600' }}>{d.toFixed(2)}</Text></View>); })}
      </View>))}
    </View></ScrollView></View>);
  }

  return (<ScrollView contentContainerStyle={styles.tabContent}>
    <Card><Pill label="PHYLOGENETIC TREE" /><Text style={styles.cardTitle}>Phylogenetic Tree Builder</Text><Text style={styles.cardDesc}>Build a UPGMA tree using Hamming distance on pre-aligned, equal-length {seqType} sequences ({SEQUENCE_TYPE_META[seqType].allowedChars}, -). Assumes an ultrametric / equal-rate evolutionary model (min 2, max 20).</Text>
      <SequenceTypeSelector value={seqType} options={['DNA', 'RNA', 'Protein']} onChange={onSelectType} testIDPrefix="phylo-seqtype" />
      <Btn testID="phylo-upload-button" title="Upload FASTA File" onPress={pickFasta} color={C.surface2} />
      <Text style={[styles.inputLabel, { marginTop: 16 }]}>OR ADD SEQUENCES MANUALLY / FROM SINGLE FILE</Text>
      <SequenceFileUpload
        testIDPrefix="phylo-single-upload"
        label="Upload Sequence File"
        allowedTypes={['DNA', 'RNA', 'Protein']}
        allowGaps
        onApplyRecord={({ sequence, detectedType, recordId }) => {
          setSeqType(detectedType);
          setManualId((prev) => prev || recordId);
          setManual(sequence);
          setManualErr(getSequenceValidationError(sequence, detectedType, true));
        }}
        onClear={() => { setManual(''); setManualErr(''); }}
      />
      <TextInput testID="phylo-label-input" value={manualId} onChangeText={setManualId} placeholder="Sequence label (e.g. Species_A)" placeholderTextColor={C.muted} style={[styles.input, { minHeight: 44, marginBottom: 8 }]} />
      <TextInput testID="phylo-sequence-input" value={manual} onChangeText={v => { setManual(v); setManualErr(getSequenceValidationError(v, seqType, true)); }} placeholder={SEQUENCE_TYPE_META[seqType].alignedPlaceholder} placeholderTextColor={C.muted} autoCapitalize="characters" multiline style={[styles.input, manualErr ? styles.inputError : null]} />
      {manualErr ? <Text testID="phylo-error" style={styles.errorText}>{manualErr}</Text> : null}
      <View style={[styles.btnRow, { marginTop: 10 }]}><Btn testID="phylo-add-button" title="Add Sequence" onPress={addManual} color={C.surface2} />{entries.length > 0 && <TouchableOpacity testID="phylo-clear-button" style={styles.btnSecondary} onPress={() => { setEntries([]); setTree(null); }} activeOpacity={0.8}><Text style={styles.btnSecondaryText}>Clear All</Text></TouchableOpacity>}</View>
    </Card>
    {entries.length > 0 && (<Card testID="phylo-entries-card"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Sequences ({entries.length}/20)</Text><View style={[styles.badge, { backgroundColor: C.accentDim, borderColor: C.accent }]}><Text style={[styles.badgeText, { color: C.accent }]}>{entries.length} loaded</Text></View></View>
      {entries.map((e, i) => (<View key={i} style={[styles.enzymeRow, i === entries.length - 1 && { borderBottomWidth: 0 }]}><View><Text style={styles.enzymeName}>{e.id}</Text><Text style={styles.enzymePos}>{e.sequence.length} bp</Text></View><TouchableOpacity testID={`phylo-remove-${e.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`} onPress={() => { setEntries(prev => prev.filter((_, j) => j !== i)); setTree(null); }} style={[styles.typeBadge, { borderColor: C.warn }]}><Text style={[styles.typeBadgeText, { color: C.warn }]}>✕ Remove</Text></TouchableOpacity></View>))}
      <View style={[styles.btnRow, { marginTop: 12 }]}>{entries.length >= 2 && <Btn testID="phylo-build-button" title={loading ? 'Building…' : '🌿 Build Tree'} onPress={buildTree} />}</View>
    </Card>)}
    {tree && (<Animated.View style={{ opacity: anim }}>
      <Card testID="phylo-result"><View style={styles.resultHeader}><Text style={styles.resultTitle}>Phylogenetic Tree</Text><ExportBtn testID="phylo-export-button" onPress={doExport} label="Export TXT" /></View>
        <Text style={[styles.cardDesc, { marginBottom: 12 }]}>UPGMA clustering (ultrametric / equal-rate model) · Hamming distance · {entries.length} taxa</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator><View style={[styles.monoBox, { minWidth: SW - 80 }]}><TreeNode node={tree} /></View></ScrollView>
        <Text style={[styles.inputLabel, { marginTop: 16 }]}>NEWICK FORMAT (WITH BRANCH LENGTHS)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator style={styles.monoBox}><Text testID="phylo-newick" style={{ fontFamily: 'monospace', fontSize: 11, color: C.accent }}>{toNewick(tree)}</Text></ScrollView>
        <Text style={[styles.inputLabel, { marginTop: 14 }]}>ASCII TREE DIAGRAM</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator style={styles.monoBox}><View>{renderTreeLines(tree).map((line, i) => (<Text key={i} style={{ fontFamily: 'monospace', fontSize: 11, color: C.text }}>{line}</Text>))}</View></ScrollView>
      </Card>
      <Card><DistMatrix /></Card>
    </Animated.View>)}
    {!tree && entries.length < 2 && (<Card><Text style={[styles.cardTitle, { fontSize: 15 }]}>How It Works</Text>{['🧬 Add 2–20 pre-aligned DNA sequences (upload FASTA or type manually)', '📏 Distances computed using Hamming distance on equal-length aligned sequences', '🌿 UPGMA algorithm builds an ultrametric tree', '📊 Distance matrix shows pairwise similarity', '⬇ Export tree as text with Newick representation'].map((f, i) => <Text key={i} style={{ color: C.text, fontSize: 13, marginBottom: 8 }}>{f}</Text>)}</Card>)}
  </ScrollView>);
}


// App entry: restores the Supabase session and only shows the dashboard to signed-in users.
export default function App() {
  return (
    <AuthProvider>
      <AuthGate>
        <HomeScreen />
      </AuthGate>
    </AuthProvider>
  );
}

function HomeScreen() {
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const isDesktop = width >= 960;
  const [tab, setTab] = useState<ToolKey | 'dashboard'>('dashboard');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const activeAdvanced = ADVANCED_TABS.find(t => t.key === tab);
  const contextTab: ToolKey = tab === 'dashboard' ? 'gc' : tab;
  const coreSeqTabs = TABS.filter(t => !['mutant', 'dock'].includes(t.key));
  const structTabs = [...TABS.filter(t => ['mutant', 'dock'].includes(t.key)), ...ADVANCED_TABS];

  return (
    <BioAnalyzerContextProvider activeTab={contextTab}>
      <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.logoRow}>
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
            onPress={() => { setTab('dashboard'); setDropdownOpen(false); }}
            activeOpacity={0.85}
          >
            <View style={styles.logoIcon}><LucideIcon name="dna" size={18} color={C.onNavy} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.logoText}>BioAnalyzer</Text>
              <Text style={styles.tagline} numberOfLines={1}>SCIENTIFIC BIOINFORMATICS &amp; STRUCTURAL WORKBENCH</Text>
            </View>
          </TouchableOpacity>
          {isDesktop && user?.email && (
            <View style={styles.userPill}>
              <LucideIcon name="user" size={13} color={C.navyMuted} />
              <Text style={styles.userPillTxt} numberOfLines={1}>{user.email}</Text>
            </View>
          )}
          {/* Advanced Tools Dropdown Button */}
          <TouchableOpacity
            testID="nav-advanced-button"
            style={[styles.advBtn, activeAdvanced && { backgroundColor: C.accent, borderColor: C.accent }]}
            onPress={() => setDropdownOpen(o => !o)}
            activeOpacity={0.8}>
            <LucideIcon name={activeAdvanced ? activeAdvanced.lucideIcon : 'layers'} size={14} color={activeAdvanced ? C.onAccent : C.navyText} />
            <Text style={[styles.advBtnTxt, activeAdvanced && { color: C.onAccent }]}>
              {activeAdvanced ? activeAdvanced.label : 'Advanced'}
            </Text>
            <LucideIcon name={dropdownOpen ? 'chevronUp' : 'chevronDown'} size={13} color={activeAdvanced ? C.onAccent : C.navyMuted} />
          </TouchableOpacity>
          <SignOutButton />
        </View>
      </View>

      {/* Dropdown Menu */}
      {dropdownOpen && (
        <View testID="nav-advanced-menu" style={styles.dropdown}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={styles.dropdownTitle}>ADVANCED TOOLS</Text>
            {ADVANCED_TABS.map(t => (
              <TouchableOpacity key={t.key}
                testID={t.testID}
                style={[styles.dropdownItem, tab === t.key && styles.dropdownItemActive]}
                onPress={() => { setTab(t.key as ToolKey); setDropdownOpen(false); }}
                activeOpacity={0.8}>
                <LucideIcon name={t.lucideIcon} size={16} color={tab === t.key ? C.accent : C.muted} />
                <Text style={[styles.dropdownLabel, tab === t.key && { color: C.accent }]}>{t.label}</Text>
                {tab === t.key && <LucideIcon name="check" size={14} color={C.accent} />}
              </TouchableOpacity>
            ))}
            <TouchableOpacity testID="nav-advanced-close" onPress={() => setDropdownOpen(false)} style={styles.dropdownClose}>
              <Text style={styles.dropdownCloseTxt}>Close</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {/* Overlay to close dropdown */}
      {dropdownOpen && (
        <TouchableOpacity style={styles.dropdownOverlay}
          onPress={() => setDropdownOpen(false)} activeOpacity={1} />
      )}

      {!isDesktop && (
        <ScrollView testID="nav-tab-bar" horizontal showsHorizontalScrollIndicator={false} style={styles.tabBarScroll} contentContainerStyle={styles.tabBarContent}>
          <TouchableOpacity
            testID="nav-dashboard"
            style={[styles.tabBtn, tab === 'dashboard' && styles.tabBtnActive]}
            onPress={() => { setTab('dashboard'); setDropdownOpen(false); }}
            activeOpacity={0.7}
          >
            <LucideIcon name="dashboard" size={14} color={tab === 'dashboard' ? C.accent : C.muted} />
            <Text style={[styles.tabLabel, tab === 'dashboard' && styles.tabLabelActive]}>Home</Text>
          </TouchableOpacity>
          {TABS.map(t => {
            const active = tab === t.key;
            return (
              <TouchableOpacity key={t.key} testID={t.testID} style={[styles.tabBtn, active && styles.tabBtnActive]} onPress={() => { setTab(t.key as ToolKey); setDropdownOpen(false); }} activeOpacity={0.7}>
                <LucideIcon name={t.lucideIcon} size={14} color={active ? C.accent : C.muted} />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <View style={[styles.workspaceBody, isDesktop && styles.workspaceBodyDesktop]}>
        {isDesktop && (
          <ScrollView testID="nav-tab-bar" style={styles.sidebar} contentContainerStyle={styles.sidebarContent} showsVerticalScrollIndicator={false}>
            <Text style={styles.sidebarSection}>OVERVIEW</Text>
            <TouchableOpacity
              testID="nav-dashboard"
              style={[styles.sidebarItem, tab === 'dashboard' && styles.sidebarItemActive]}
              onPress={() => { setTab('dashboard'); setDropdownOpen(false); }}
              activeOpacity={0.75}
            >
              <LucideIcon name="dashboard" size={16} color={tab === 'dashboard' ? C.accent : C.navyMuted} />
              <Text style={[styles.sidebarLabel, tab === 'dashboard' && styles.sidebarLabelActive]}>Dashboard</Text>
            </TouchableOpacity>

            <Text style={[styles.sidebarSection, { marginTop: 14 }]}>CORE SEQUENCE</Text>
            {coreSeqTabs.map(t => {
              const active = tab === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  testID={t.testID}
                  style={[styles.sidebarItem, active && styles.sidebarItemActive]}
                  onPress={() => { setTab(t.key as ToolKey); setDropdownOpen(false); }}
                  activeOpacity={0.75}
                >
                  <LucideIcon name={t.lucideIcon} size={16} color={active ? C.accent : C.navyMuted} />
                  <Text style={[styles.sidebarLabel, active && styles.sidebarLabelActive]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}

            <Text style={[styles.sidebarSection, { marginTop: 14 }]}>STRUCTURE &amp; DISCOVERY</Text>
            {structTabs.map(t => {
              const active = tab === t.key;
              const isAdv = ADVANCED_TABS.some(a => a.key === t.key);
              return (
                <TouchableOpacity
                  key={t.key}
                  testID={isAdv ? `sidebar-${t.testID}` : t.testID}
                  style={[styles.sidebarItem, active && styles.sidebarItemActive]}
                  onPress={() => { setTab(t.key as ToolKey); setDropdownOpen(false); }}
                  activeOpacity={0.75}
                >
                  <LucideIcon name={t.lucideIcon} size={16} color={active ? C.accent2 : C.navyMuted} />
                  <Text style={[styles.sidebarLabel, active && styles.sidebarLabelActive]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          {tab === 'dashboard' && <DashboardView onSelectTool={(k) => { setTab(k); setDropdownOpen(false); }} />}
          {tab === 'gc' && <GCTab />}
          {tab === 'rc' && <RCTab />}
          {tab === 'trans' && <TranslateTab />}
          {tab === 'align' && <AlignTab />}
          {tab === 're' && <RETab />}
          {tab === 'orf' && <ORFTab />}
          {tab === 'primer' && <PrimerTab />}
          {tab === 'codon' && <CodonTab />}
          {tab === 'mw' && <MWTab />}
          {tab === 'fasta' && <FastaTab />}
          {tab === 'pdb' && <PDBTab />}
          {tab === 'motif' && <MotifTab />}
          {tab === 'phylo' && <PhyloTab />}
          {tab === 'mutant' && <MutantViewerTab />}
          {tab === 'dock' && <DockingTab />}
        </View>
      </View>
      <AIAssistant />
    </View>
    </BioAnalyzerContextProvider>
  );
}

// ─── STYLES ───

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  workspaceBody: { flex: 1 },
  workspaceBodyDesktop: { flexDirection: 'row' },
  sidebar: { width: 244, flexGrow: 0, backgroundColor: C.navy, borderRightWidth: 1, borderRightColor: C.navyBorder },
  sidebarContent: { paddingVertical: 16, paddingHorizontal: 12, paddingBottom: 32, gap: 2 },
  sidebarSection: { fontSize: 10, color: C.navyMuted, fontWeight: '700', letterSpacing: 1.0, paddingHorizontal: 10, paddingBottom: 6 },
  sidebarItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 6, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  sidebarItemActive: { backgroundColor: C.navySurface, borderLeftColor: C.accent },
  sidebarIcon: { fontSize: 14, color: C.navyMuted, width: 18, textAlign: 'center' },
  sidebarIconActive: { color: C.accent },
  sidebarLabel: { fontSize: 13, color: C.navyText, fontWeight: '500' },
  sidebarLabelActive: { color: C.onNavy, fontWeight: '700' },
  chatSheetDesktop: {
    width: 400,
    maxWidth: 400,
    height: 560,
    maxHeight: Platform.OS === 'web' ? ('calc(100vh - 100px)' as any) : '82%',
    alignSelf: 'flex-end',
    marginRight: 24,
    marginBottom: 24,
  },
  chatSheetTablet: {
    width: 380,
    maxWidth: '92%',
    height: 520,
    maxHeight: Platform.OS === 'web' ? ('calc(100vh - 100px)' as any) : '82%',
    alignSelf: 'flex-end',
    marginRight: 16,
    marginBottom: 20,
  },
  chatSheetMobile: {
    width: '94%',
    maxWidth: 420,
    height: '78%',
    maxHeight: Platform.OS === 'web' ? ('calc(100vh - 48px)' as any) : '85%',
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: {
    paddingTop: Platform.OS === 'web' ? 12 : 50,
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: C.navy,
    borderBottomWidth: 1,
    borderBottomColor: C.navyBorder,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', maxWidth: 1280, alignSelf: 'center' },
  logoIcon: { width: 34, height: 34, borderRadius: 8, backgroundColor: C.navySurface, borderWidth: 1, borderColor: C.navyBorder, justifyContent: 'center', alignItems: 'center' },
  logoGlyph: { fontSize: 16, color: C.onNavy },
  logoText: { fontSize: 17, fontWeight: '700', color: C.onNavy, letterSpacing: 0.2 },
  tagline: { fontSize: 10, color: C.navyMuted, letterSpacing: 0.7 },
  userPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.navySurface, borderWidth: 1, borderColor: C.navyBorder, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6, maxWidth: 220 },
  userPillTxt: { fontSize: 11, color: C.navyText, fontWeight: '500' },
  tabBarScroll: { backgroundColor: C.surface, borderBottomWidth: 1, borderBottomColor: C.border, flexGrow: 0 },
  tabBarContent: { paddingHorizontal: 12, flexGrow: 1, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-start', gap: 2 },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent', minHeight: 44 },
  tabBtnActive: { borderBottomColor: C.accent },
  tabIcon: { fontSize: 13, color: C.muted },
  tabIconActive: { color: C.accent },
  tabLabel: { fontSize: 12, color: C.muted, fontWeight: '600', letterSpacing: 0.1 },
  tabLabelActive: { color: C.white, fontWeight: '700' },
  tabContent: { padding: 18, paddingBottom: 96, gap: 16, width: '100%', maxWidth: 1240, alignSelf: 'center' },
  toolSplitDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, width: '100%' },
  toolSplitMobile: { gap: 16, width: '100%' },
  toolMainCol: { flex: 1, minWidth: 0, gap: 16 },
  card: { backgroundColor: C.surface, borderRadius: 8, borderWidth: 1, borderColor: C.border, padding: 18 },
  pill: { alignSelf: 'flex-start', backgroundColor: C.surface2, borderWidth: 1, borderColor: C.borderBright, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 10 },
  pillText: { fontSize: 10, color: C.accent, fontWeight: '700', letterSpacing: 0.8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: C.white, marginBottom: 5 },
  cardDesc: { fontSize: 13, color: C.muted, lineHeight: 19, marginBottom: 14 },
  inputLabel: { fontSize: 11, color: C.muted, fontWeight: '600', letterSpacing: 0.6, marginBottom: 6 },
  input: { backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.border, borderRadius: 6, padding: 12, color: C.white, fontSize: 13, fontFamily: 'monospace', minHeight: 72, textAlignVertical: 'top' },
  inputError: { borderColor: C.warn },
  errorText: { color: C.warn, fontSize: 12, marginTop: 5 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btnPrimary: { flex: 1, backgroundColor: C.accent, borderRadius: 6, paddingVertical: 11, alignItems: 'center' },
  btnPrimaryText: { color: C.onAccent, fontWeight: '700', fontSize: 13, letterSpacing: 0.2 },
  btnSecondary: { paddingHorizontal: 16, borderRadius: 6, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2, justifyContent: 'center' },
  btnSecondaryText: { color: C.text, fontWeight: '600', fontSize: 13 },
  exportBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: C.borderBright, borderRadius: 6, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: C.surface2 },
  exportBtnText: { color: C.text, fontWeight: '600', fontSize: 12, letterSpacing: 0.2 },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  resultTitle: { fontSize: 15, fontWeight: '700', color: C.white },
  badge: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  sectionTitle: { fontSize: 11, color: C.muted, fontWeight: '700', letterSpacing: 0.8, marginBottom: 9 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statCard: { flex: 1, borderWidth: 1, borderRadius: 6, backgroundColor: C.inputBg, padding: 12, alignItems: 'center' },
  statValue: { fontSize: 17, fontWeight: '700' },
  statLabel: { fontSize: 10, color: C.muted, marginTop: 3, letterSpacing: 0.5 },
  barLabel: { fontSize: 10, color: C.muted, textAlign: 'center', marginBottom: 7, letterSpacing: 0.5 },
  barTrack: { height: 10, backgroundColor: C.atBar, borderRadius: 4, overflow: 'hidden', position: 'relative' },
  barFill: { height: '100%', backgroundColor: C.gcBar, borderRadius: 4 },
  barDivider: { position: 'absolute', top: 0, bottom: 0, width: 1.5, backgroundColor: '#ffffff55' },
  barLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5, marginBottom: 16 },
  barLegendText: { fontSize: 11, fontWeight: '700' },
  barCutoff: { fontSize: 10, color: C.muted },
  baseRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  baseTag: { flex: 1, borderWidth: 1, borderRadius: 6, backgroundColor: C.inputBg, padding: 10, alignItems: 'center', gap: 3 },
  baseDot: { width: 7, height: 7, borderRadius: 4 },
  baseLabel: { fontSize: 14, fontWeight: '700' },
  baseCount: { fontSize: 12, color: C.white, fontWeight: '600' },
  basePct: { fontSize: 10, color: C.muted },
  tmCard: { backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.border, borderRadius: 6, padding: 14, alignItems: 'center' },
  tmLabel: { fontSize: 11, color: C.muted, letterSpacing: 0.5, marginBottom: 5 },
  tmValue: { fontSize: 24, fontWeight: '700', color: C.white },
  tmNote: { fontSize: 11, color: C.muted, marginTop: 4 },
  monoBox: { backgroundColor: C.inputBg, borderRadius: 6, borderWidth: 1, borderColor: C.border, padding: 12 },
  monoLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 6 },
  monoSeq: { fontFamily: 'monospace', fontSize: 13, letterSpacing: 0.6 },
  codonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  codonCell: { borderWidth: 1, borderRadius: 5, padding: 8, alignItems: 'center', minWidth: 56 },
  codonText: { fontFamily: 'monospace', fontSize: 11, color: C.muted },
  codonAA: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  alignBox: { backgroundColor: C.inputBg, borderRadius: 6, borderWidth: 1, borderColor: C.border, padding: 12, marginVertical: 12 },
  alignSeq: { fontFamily: 'monospace', fontSize: 13, letterSpacing: 0.8 },
  alignMid: { fontFamily: 'monospace', fontSize: 13, letterSpacing: 0.8, color: C.green },
  legendRow: { flexDirection: 'row', gap: 16 },
  legendItem: { fontSize: 11, color: C.muted },
  enzymeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 11 },
  enzymeName: { fontSize: 14, fontWeight: '700', color: C.white },
  enzymeSite: { fontFamily: 'monospace', fontSize: 12, color: C.accent, marginTop: 2 },
  enzymeCount: { fontSize: 16, fontWeight: '700', color: C.white },
  enzymePos: { fontSize: 11, color: C.muted, marginTop: 2 },
  orfRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 11 },
  orfLeft: { gap: 5 },
  orfRight: { alignItems: 'flex-end' },
  frameTag: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-start' },
  frameTagText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  orfPos: { fontSize: 12, color: C.muted },
  orfLen: { fontSize: 15, fontWeight: '700', color: C.white },
  orfAA: { fontSize: 11, color: C.muted, marginTop: 1 },
  primerCard: { borderWidth: 1, borderRadius: 6, backgroundColor: C.inputBg, padding: 13 },
  primerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  primerLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4 },
  warnTag: { backgroundColor: C.warnDim, borderWidth: 1, borderColor: C.warn, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  warnTagText: { fontSize: 10, color: C.warn, fontWeight: '700' },
  primerStats: { flexDirection: 'row', gap: 14, marginTop: 8 },
  primerStat: { fontSize: 11, color: C.muted },
  ampLen: { fontSize: 12, color: C.muted },
  codonTableHeader: { flexDirection: 'row', paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border, marginBottom: 2 },
  codonTH: { fontSize: 10, color: C.muted, fontWeight: '700', letterSpacing: 0.6 },
  codonTableRow: { flexDirection: 'row', paddingVertical: 7, paddingHorizontal: 6, borderRadius: 4 },
  codonTD: { fontSize: 12, color: C.text },
  mwDetail: { backgroundColor: C.inputBg, borderRadius: 6, borderWidth: 1, borderColor: C.border, padding: 12, marginBottom: 12, gap: 8 },
  mwRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mwBase: { fontSize: 14, fontWeight: '700', width: 16 },
  mwCount: { flex: 1, fontSize: 12, color: C.muted },
  mwMass: { fontSize: 12, color: C.white, fontWeight: '600' },
  uploadBox: { borderWidth: 1, borderColor: C.borderBright, borderStyle: 'dashed', borderRadius: 6, padding: 24, alignItems: 'center', marginBottom: 4, backgroundColor: C.inputBg },
  uploadIconBox: { width: 44, height: 44, borderRadius: 10, backgroundColor: C.accentDim, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  uploadText: { fontSize: 14, color: C.white, fontWeight: '600', marginBottom: 4, textAlign: 'center' },
  uploadSub: { fontSize: 11, color: C.muted },
  fastaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 10, borderWidth: 1, borderColor: 'transparent', borderRadius: 6, paddingHorizontal: 8, marginBottom: 2 },
  fastaLeft: { flex: 1, gap: 3 }, fastaRight: { alignItems: 'flex-end', minWidth: 60 },
  fastaId: { fontSize: 13, fontWeight: '700', color: C.white },
  fastaDesc: { fontSize: 11, color: C.muted },
  fastaLen: { fontSize: 14, fontWeight: '700', color: C.accent },
  fastaLenUnit: { fontSize: 10, color: C.muted },
  fastaGC: { fontSize: 11, color: C.gold, marginTop: 2 },
  typeBadge: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  typeBadgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: C.border, backgroundColor: C.inputBg, alignItems: 'center' },
  modeBtnActive: { backgroundColor: C.accent, borderColor: C.accent },
  modeBtnText: { fontSize: 12, fontWeight: '600', color: C.text },
  glContainer: { borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: C.border, position: 'relative' },
  glCanvas: { width: '100%', height: 320 },
  glOverlay: { position: 'absolute', bottom: 8, right: 10 },
  glHint: { color: C.muted, fontSize: 10, letterSpacing: 0.5 },
  zoomRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  zoomBtn: { flex: 1, paddingVertical: 9, borderRadius: 6, borderWidth: 1, borderColor: C.borderBright, alignItems: 'center', backgroundColor: C.surface2 },
  zoomBtnText: { fontSize: 12, color: C.text, fontWeight: '600' },
  seqPickerBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 6, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2 },
  seqPickerBtnActive: { backgroundColor: C.accent, borderColor: C.accent },
  seqPickerText: { fontSize: 12, color: C.text, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, marginBottom: 4 },
  toggleBox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: C.borderBright, alignItems: 'center', justifyContent: 'center' },
  toggleLabel: { flex: 1, fontSize: 12, color: C.text },
  motifSection: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12 },
  hitTag: { borderWidth: 1, borderColor: C.borderBright, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: C.accentDim },
  hitTagText: { fontSize: 11, color: C.accent, fontFamily: 'monospace' },
  treeLeaf: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  treeBar: { height: 10, borderRadius: 2, minWidth: 4 },
  treeLeafLabel: { fontSize: 12, color: C.text, fontFamily: 'monospace' },
  treeBranch: { fontSize: 12, color: C.muted, fontFamily: 'monospace', marginBottom: 2 },
  matCell: { width: 52, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 0.5, borderColor: C.border, textAlign: 'center' },
  fabWrap: { position: 'absolute', bottom: 24, right: 24, alignItems: 'center', zIndex: 900 },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: C.navy,
    borderWidth: 1,
    borderColor: C.navyBorder,
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 11,
    shadowColor: '#0b192c',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  fabGlyph: { fontSize: 14, color: C.accent, fontWeight: '700' },
  fabLabel: { fontSize: 12, color: C.onNavy, fontWeight: '600', letterSpacing: 0.3 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,25,44,0.45)' },
  chatSheet: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borderBright,
    flexDirection: 'column',
    overflow: 'hidden',
    shadowColor: '#0b192c',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  chatHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: C.border, flexShrink: 0 },
  chatTitle: { fontSize: 15, fontWeight: '700', color: C.white },
  chatSubtitle: { fontSize: 10, color: C.muted, letterSpacing: 0.6 },
  chatClose: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center', padding: 4 },
  chatMsgs: { flex: 1, minHeight: 0, ...(Platform.OS === 'web' ? { overflowY: 'auto' as any } : {}) },
  msgRow: { marginBottom: 8, width: '100%', minWidth: 0 },
  msgRowUser: { alignItems: 'flex-end' },
  msgBubble: { flexDirection: 'column', alignItems: 'flex-start', backgroundColor: C.surface2, borderRadius: 8, padding: 10, maxWidth: '88%', minWidth: 0, borderWidth: 1, borderColor: C.border },
  msgUser: { backgroundColor: C.accent, borderColor: C.accent },
  msgBot: {},
  msgText: {
    fontSize: 13,
    color: C.text,
    lineHeight: 19,
    flexShrink: 1,
    maxWidth: '100%',
    ...(Platform.OS === 'web'
      ? { overflowWrap: 'anywhere' as any, wordBreak: 'break-word' as any, whiteSpace: 'pre-wrap' as any }
      : {}),
  },
  chatInputRow: { flexDirection: 'row', alignItems: 'flex-end', padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: C.border, flexShrink: 0 },
  chatInput: { flex: 1, minWidth: 0, backgroundColor: C.inputBg, borderWidth: 1, borderColor: C.border, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8, color: C.white, fontSize: 13, minHeight: 40, maxHeight: 96 },
  sendBtn: { width: 38, height: 38, borderRadius: 6, backgroundColor: C.accent, justifyContent: 'center', alignItems: 'center' },
  sendBtnText: { color: C.onAccent, fontSize: 16, fontWeight: '800' },
  // ─── Dropdown + Advanced button styles ───
  advBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.navyBorder,
    borderRadius: 6, paddingHorizontal: 11, paddingVertical: 7, backgroundColor: C.navySurface
  },
  advBtnTxt: { fontSize: 12, color: C.navyText, fontWeight: '600' },
  advBtnArrow: { fontSize: 9, color: C.muted, marginLeft: 2 },
  dropdown: {
    position: 'absolute', top: Platform.OS === 'web' ? 58 : 104, right: 16, width: 280, maxWidth: '90%', maxHeight: '72%' as any, backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.borderBright, borderRadius: 8, zIndex: 999,
    elevation: 12, paddingVertical: 6
  },
  dropdownTitle: {
    fontSize: 10, color: C.muted, fontWeight: '700', letterSpacing: 1.0,
    paddingHorizontal: 14, paddingVertical: 8
  },
  dropdownItem: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14,
    paddingVertical: 11, borderRadius: 6, marginHorizontal: 6
  },
  dropdownItemActive: { backgroundColor: C.accentDim },
  dropdownIcon: { fontSize: 15, color: C.accent },
  dropdownLabel: { flex: 1, fontSize: 13, fontWeight: '600', color: C.text },
  dropdownClose: {
    alignItems: 'center', paddingVertical: 9, marginTop: 4,
    borderTopWidth: 1, borderTopColor: C.border
  },
  dropdownCloseTxt: { fontSize: 12, color: C.muted },
  dropdownOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 998 },
  webviewContainer: { borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: C.border, height: Platform.OS === 'web' ? 460 : 320 },
  webview: { flex: 1, backgroundColor: C.bg },
  webviewLoading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  webviewHint: { alignItems: 'center', paddingVertical: 6 },
  webviewHintTxt: { color: C.muted, fontSize: 11, letterSpacing: 0.3 },
  resBadge: { borderWidth: 1, borderColor: C.border, borderRadius: 6, padding: 8, alignItems: 'center', minWidth: 52, backgroundColor: C.surface2 },
  resBadgeTop: { fontSize: 11, fontWeight: '700', color: C.text },
  resBadgeBot: { fontSize: 10, color: C.muted, marginTop: 2 },
  infoBox: { backgroundColor: C.inputBg, borderRadius: 6, borderWidth: 1, borderColor: C.border, padding: 12, alignItems: 'center', marginTop: 12 },
  infoLabel: { fontSize: 10, color: C.muted, letterSpacing: 0.8, marginBottom: 4 },
  infoValue: { fontSize: 20, fontWeight: '700', color: C.accent },
  infoSub: { fontSize: 11, color: C.muted, marginTop: 3 },
  effectCard: { flex: 1, backgroundColor: C.inputBg, borderRadius: 6, borderWidth: 1, borderColor: C.border, padding: 10, alignItems: 'center' },
  effectValue: { fontSize: 13, fontWeight: '700', color: C.accent },
  effectLabel: { fontSize: 10, color: C.muted, marginTop: 3, textAlign: 'center' },
  noticeBox: { backgroundColor: C.warnDim, borderRadius: 6, borderWidth: 1, borderColor: C.warn, padding: 10, marginTop: 8 },
  noticeTxt: { fontSize: 11, color: C.warn, lineHeight: 16 },
});
