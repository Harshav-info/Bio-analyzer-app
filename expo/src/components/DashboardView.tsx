import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { fetchMutationHistoryPage, type PersistedMutationRow } from '../services/mutationPersistence';
import { theme as C } from '../theme';
import { LucideIcon, type LucideIconName } from './LucideIcon';

export interface DashboardToolMeta {
  key: string;
  label: string;
  shortLabel: string;
  category: 'Sequence Analysis' | 'Structure & Discovery';
  description: string;
  icon: LucideIconName;
  testID: string;
  featured?: boolean;
  priorityOrder?: number;
}

export const ALL_BIOANALYZER_TOOLS: DashboardToolMeta[] = [
  {
    key: 'gc',
    label: 'Sequence Analysis (GC & Tm)',
    shortLabel: 'GC Content',
    category: 'Sequence Analysis',
    description: 'Compute GC/AT composition, base breakdown, and melting temperature (Tm) with CSV export.',
    icon: 'barChart',
    testID: 'dash-tool-gc',
    featured: true,
    priorityOrder: 1,
  },
  {
    key: 'mutant',
    label: 'Mutation Analysis',
    shortLabel: 'Mutant Viewer',
    category: 'Structure & Discovery',
    description: 'Model point mutations with OpenMM relaxation, RMSD/clash metrics, and trajectory animation.',
    icon: 'flask',
    testID: 'dash-tool-mutant',
    featured: true,
    priorityOrder: 2,
  },
  {
    key: 'dock',
    label: 'Ligand Docking',
    shortLabel: 'Docking',
    category: 'Structure & Discovery',
    description: 'Prepare receptors/ligands, drag poses in 3D, score with AutoDock Vina, and run Auto-Dock.',
    icon: 'target',
    testID: 'dash-tool-dock',
    featured: true,
    priorityOrder: 3,
  },
  {
    key: 'pdb',
    label: '3D Molecular Viewer',
    shortLabel: '3D PDB Viewer',
    category: 'Structure & Discovery',
    description: 'Inspect PDB protein structures in cartoon, stick, or surface representations with chain summaries.',
    icon: 'atom',
    testID: 'dash-tool-pdb',
    featured: true,
    priorityOrder: 4,
  },
  {
    key: 'rc',
    label: 'Reverse Complement',
    shortLabel: 'Rev. Comp.',
    category: 'Sequence Analysis',
    description: 'Generate 5′→3′ reverse complement DNA strands and verify base-pair symmetry.',
    icon: 'refresh',
    testID: 'dash-tool-rc',
  },
  {
    key: 'trans',
    label: 'Protein Translation',
    shortLabel: 'Translate',
    category: 'Sequence Analysis',
    description: 'Translate DNA coding sequences into amino acid chains using the standard genetic code.',
    icon: 'dna',
    testID: 'dash-tool-trans',
  },
  {
    key: 'align',
    label: 'Sequence Alignment',
    shortLabel: 'Align',
    category: 'Sequence Analysis',
    description: 'Perform global Needleman-Wunsch pairwise alignment with identity and gap statistics.',
    icon: 'layers',
    testID: 'dash-tool-align',
  },
  {
    key: 're',
    label: 'Restriction Enzymes',
    shortLabel: 'Restriction',
    category: 'Sequence Analysis',
    description: 'Scan DNA for 15 common restriction enzyme recognition and cleavage sites.',
    icon: 'scissors',
    testID: 'dash-tool-re',
  },
  {
    key: 'orf',
    label: 'ORF Finder',
    shortLabel: 'ORF Finder',
    category: 'Sequence Analysis',
    description: 'Detect open reading frames across all six reading frames with start/stop coordinates.',
    icon: 'search',
    testID: 'dash-tool-orf',
  },
  {
    key: 'primer',
    label: 'Primer Designer',
    shortLabel: 'Primer',
    category: 'Sequence Analysis',
    description: 'Design forward/reverse PCR primers with Tm, GC clamp, dimer, and hairpin checks.',
    icon: 'sliders',
    testID: 'dash-tool-primer',
  },
  {
    key: 'codon',
    label: 'Codon Usage',
    shortLabel: 'Codon',
    category: 'Sequence Analysis',
    description: 'Analyze codon frequency distributions and amino acid usage across coding sequences.',
    icon: 'activity',
    testID: 'dash-tool-codon',
  },
  {
    key: 'mw',
    label: 'Molecular Weight',
    shortLabel: 'MW',
    category: 'Sequence Analysis',
    description: 'Calculate exact ssDNA and dsDNA molecular weights in Daltons and kDa.',
    icon: 'scale',
    testID: 'dash-tool-mw',
  },
  {
    key: 'fasta',
    label: 'FASTA Parser',
    shortLabel: 'FASTA Parser',
    category: 'Structure & Discovery',
    description: 'Parse multi-record DNA, RNA, and protein FASTA files with per-record statistics.',
    icon: 'fileText',
    testID: 'dash-tool-fasta',
  },
  {
    key: 'motif',
    label: 'Motif Finder',
    shortLabel: 'Motif Finder',
    category: 'Structure & Discovery',
    description: 'Search sequences using IUPAC degenerate motifs with optional mismatch tolerance.',
    icon: 'microscope',
    testID: 'dash-tool-motif',
  },
  {
    key: 'phylo',
    label: 'Phylogenetic Tree',
    shortLabel: 'Phylogenetic Tree',
    category: 'Structure & Discovery',
    description: 'Build UPGMA distance matrices and Newick phylogenetic trees from aligned sequences.',
    icon: 'gitBranch',
    testID: 'dash-tool-phylo',
  },
];

interface DashboardViewProps {
  onSelectTool: (toolKey: any) => void;
}

export function DashboardView({ onSelectTool }: DashboardViewProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const isMedium = width >= 600;
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<PersistedMutationRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    fetchMutationHistoryPage(0, 4)
      .then(res => {
        if (active) setHistory(res.rows);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const featuredTools = useMemo(
    () =>
      ALL_BIOANALYZER_TOOLS.filter(t => t.featured).sort(
        (a, b) => (a.priorityOrder ?? 99) - (b.priorityOrder ?? 99)
      ),
    []
  );

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_BIOANALYZER_TOOLS;
    return ALL_BIOANALYZER_TOOLS.filter(
      t =>
        t.label.toLowerCase().includes(q) ||
        t.shortLabel.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [query]);

  const cardWidth = isWide ? '48.8%' : isMedium ? '48.5%' : '100%';
  const gridCardWidth = isWide ? '32%' : isMedium ? '48.5%' : '100%';

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Welcome & Search Header */}
      <View style={styles.heroCard} testID="dashboard-header">
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>BIOANALYZER WORKBENCH</Text>
            <Text style={styles.heroTitle}>Scientific Analysis Dashboard</Text>
            <Text style={styles.heroSubtitle}>
              {user?.email ? `Signed in as ${user.email}` : 'Authenticated session'} · 15 validated bioinformatics &amp; structural biology tools
            </Text>
          </View>
          <View style={styles.kpiRow}>
            <View style={styles.kpiPill}>
              <Text style={styles.kpiValue}>15</Text>
              <Text style={styles.kpiLabel}>Tools</Text>
            </View>
            <View style={[styles.kpiPill, { borderColor: C.accent2 }]}>
              <Text style={[styles.kpiValue, { color: C.accent2 }]}>{history.length}</Text>
              <Text style={styles.kpiLabel}>Recent Runs</Text>
            </View>
          </View>
        </View>

        <View style={styles.searchWrap}>
          <LucideIcon name="search" size={16} color={C.muted} />
          <TextInput
            testID="dashboard-search-input"
            value={query}
            onChangeText={setQuery}
            placeholder="Search tools (e.g. Docking, Mutation, GC, FASTA, Primer)..."
            placeholderTextColor={C.muted}
            style={styles.searchInput}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
              <LucideIcon name="close" size={15} color={C.muted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Priority Scientific Workflows */}
      {query.trim().length === 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>PRIORITY WORKFLOWS</Text>
            <Text style={styles.sectionHint}>Core sequence, mutation, docking, and 3D structure entry points</Text>
          </View>
          <View style={styles.grid}>
            {featuredTools.map(tool => (
              <TouchableOpacity
                key={tool.key}
                testID={`featured-${tool.testID}`}
                style={[styles.featuredCard, { width: cardWidth as any }]}
                onPress={() => onSelectTool(tool.key)}
                activeOpacity={0.85}
              >
                <View style={styles.cardHeaderRow}>
                  <View style={styles.iconBox}>
                    <LucideIcon name={tool.icon} size={20} color={C.accent} />
                  </View>
                  <View style={styles.catBadge}>
                    <Text style={styles.catBadgeText}>{tool.category.toUpperCase()}</Text>
                  </View>
                </View>
                <Text style={styles.featuredTitle}>{tool.label}</Text>
                <Text style={styles.featuredDesc}>{tool.description}</Text>
                <View style={styles.launchRow}>
                  <Text style={styles.launchText}>Open Tool</Text>
                  <LucideIcon name="arrowRight" size={14} color={C.accent} />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* All 15 Tools Directory */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {query.trim() ? `MATCHING TOOLS (${filteredTools.length})` : 'ALL SCIENTIFIC TOOLS (15)'}
          </Text>
        </View>
        {filteredTools.length === 0 ? (
          <View style={styles.emptyBox}>
            <LucideIcon name="search" size={20} color={C.muted} />
            <Text style={styles.emptyTitle}>No tools matched "{query}"</Text>
            <Text style={styles.emptyDesc}>Clear your search to browse all 15 BioAnalyzer tools.</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {filteredTools.map(tool => (
              <TouchableOpacity
                key={tool.key}
                testID={tool.testID}
                style={[styles.toolCard, { width: gridCardWidth as any }]}
                onPress={() => onSelectTool(tool.key)}
                activeOpacity={0.85}
              >
                <View style={styles.toolTop}>
                  <View style={styles.smallIconBox}>
                    <LucideIcon name={tool.icon} size={17} color={C.accent2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toolTitle} numberOfLines={1}>{tool.shortLabel}</Text>
                    <Text style={styles.toolCat}>{tool.category}</Text>
                  </View>
                  <LucideIcon name="arrowRight" size={14} color={C.muted} />
                </View>
                <Text style={styles.toolDesc} numberOfLines={2}>{tool.description}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Recent Mutation Activity (Real Supabase History) */}
      <View style={styles.section}>
        <View style={[styles.sectionHeader, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <LucideIcon name="history" size={15} color={C.accent} />
            <Text style={styles.sectionTitle}>RECENT MUTATION ACTIVITY</Text>
          </View>
          <TouchableOpacity onPress={() => onSelectTool('mutant')} activeOpacity={0.8}>
            <Text style={styles.linkText}>Open Mutant Viewer</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.historyCard}>
          {historyLoading ? (
            <View style={styles.historyEmpty}>
              <ActivityIndicator size="small" color={C.accent} />
              <Text style={styles.emptyDesc}>Loading recent mutation history…</Text>
            </View>
          ) : history.length === 0 ? (
            <View style={styles.historyEmpty}>
              <Text style={styles.emptyTitle}>No saved mutation runs yet</Text>
              <Text style={styles.emptyDesc}>
                Run an OpenMM structural mutation in Mutant Viewer to persist and review trajectories here.
              </Text>
            </View>
          ) : (
            history.map((item, idx) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.historyRow, idx === history.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => onSelectTool('mutant')}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyTitle}>
                    {item.structure_identifier || item.structure_name} · {item.wild_type_residue} {item.chain_id}:{item.residue_number}{item.insertion_code} → {item.target_amino_acid}
                  </Text>
                  <Text style={styles.historyMeta}>
                    {new Date(item.created_at).toLocaleString()} · {item.frame_count} frames{typeof item.runtime_seconds === 'number' ? ` · ${item.runtime_seconds.toFixed(1)}s` : ''}
                  </Text>
                </View>
                <View style={styles.statusTag}>
                  <Text style={styles.statusTagText}>{item.status || 'completed'}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 96, gap: 20, width: '100%', maxWidth: 1140, alignSelf: 'center' },
  heroCard: {
    backgroundColor: C.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    gap: 14,
  },
  heroTop: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  heroEyebrow: { fontSize: 10, fontWeight: '700', color: C.accent2, letterSpacing: 1.0, marginBottom: 4 },
  heroTitle: { fontSize: 22, fontWeight: '700', color: C.white, letterSpacing: -0.2 },
  heroSubtitle: { fontSize: 13, color: C.muted, marginTop: 4 },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiPill: {
    backgroundColor: C.inputBg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    minWidth: 78,
  },
  kpiValue: { fontSize: 18, fontWeight: '700', color: C.accent },
  kpiLabel: { fontSize: 10, fontWeight: '600', color: C.muted, marginTop: 2 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.inputBg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, fontSize: 13, color: C.white, paddingVertical: 2 },
  section: { gap: 10 },
  sectionHeader: { gap: 2 },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: C.muted, letterSpacing: 0.9 },
  sectionHint: { fontSize: 12, color: C.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  featuredCard: {
    backgroundColor: C.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    gap: 8,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: C.accentDim,
    borderWidth: 1,
    borderColor: 'rgba(2,132,199,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBadge: {
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  catBadgeText: { fontSize: 9, fontWeight: '700', color: C.muted, letterSpacing: 0.6 },
  featuredTitle: { fontSize: 16, fontWeight: '700', color: C.white },
  featuredDesc: { fontSize: 12, color: C.muted, lineHeight: 18, flex: 1 },
  launchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  launchText: { fontSize: 12, fontWeight: '700', color: C.accent },
  toolCard: {
    backgroundColor: C.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    gap: 8,
  },
  toolTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  smallIconBox: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: C.accent2Dim,
    borderWidth: 1,
    borderColor: 'rgba(13,148,136,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolTitle: { fontSize: 14, fontWeight: '700', color: C.white },
  toolCat: { fontSize: 10, color: C.muted, fontWeight: '600' },
  toolDesc: { fontSize: 12, color: C.muted, lineHeight: 17 },
  historyCard: {
    backgroundColor: C.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    gap: 10,
  },
  historyTitle: { fontSize: 13, fontWeight: '700', color: C.white },
  historyMeta: { fontSize: 11, color: C.muted, marginTop: 2 },
  statusTag: {
    backgroundColor: C.greenDim,
    borderWidth: 1,
    borderColor: 'rgba(5,150,105,0.25)',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusTagText: { fontSize: 10, fontWeight: '700', color: C.green },
  historyEmpty: { paddingVertical: 18, alignItems: 'center', gap: 6 },
  emptyBox: {
    backgroundColor: C.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: C.white },
  emptyDesc: { fontSize: 12, color: C.muted, textAlign: 'center', maxWidth: 420 },
  linkText: { fontSize: 12, fontWeight: '700', color: C.accent },
});
