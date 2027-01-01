export interface ScientificInsightContent {
  toolTitle: string;
  hasResults: boolean;
  concept: string;
  interpretation: string[];
  whyItMatters: string;
  considerations: string;
}

export function buildGCInsights(
  result: { gc: number; at: number; len: number; A: number; T: number; U?: number; G: number; C: number; seqType?: 'DNA' | 'RNA' } | null
): ScientificInsightContent {
  const concept =
    'GC content is the percentage of guanine (G) and cytosine (C) bases in a DNA sequence. G–C pairs form three hydrogen bonds and stronger base-stacking interactions than A–T pairs (two hydrogen bonds), directly influencing DNA duplex thermal stability and melting temperature (Tm).';
  const whyItMatters =
    'GC composition informs PCR annealing temperature selection, sequencing read uniformity, probe hybridization stringency, and regional genome structure analysis.';
  const considerations =
    'No single GC percentage is universally "ideal": optimal ranges depend on assay goals and organismal context. High GC is not inherently better or worse, though very high (>65%) or very low (<35%) regions can challenge PCR amplification or sequencing coverage. Sequence context (local GC clusters, repeats, and salt concentration) also affects duplex behavior.';

  if (!result) {
    return {
      toolTitle: 'GC Content Analyzer',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a DNA sequence (A, T, G, C) and run Calculate to inspect base composition, GC/AT balance, and an approximate Tm estimate.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const isRNA = result.seqType === 'RNA';
  const tuCount = isRNA ? (result.U ?? result.T) : result.T;
  const tuBase = isRNA ? 'U' : 'T';
  const unitLabel = isRNA ? 'nt' : 'bp';
  const tmStr =
    result.len < 14
      ? `${(result.A + tuCount) * 2 + (result.G + result.C) * 4} °C (Wallace rule, <14 ${unitLabel})`
      : `${(64.9 + (41 * (result.G + result.C - 16.4)) / result.len).toFixed(1)} °C (basic salt-adjusted, ≥14 ${unitLabel})`;

  let contextNote = 'Balanced G/C and A/T composition, which typically supports predictable primer annealing and standard PCR conditions.';
  if (isRNA) {
    contextNote =
      result.gc > 60
        ? 'Elevated GC proportion (>60%) in RNA increases stem-loop and secondary-structure stability.'
        : result.gc < 40
        ? 'Lower GC proportion (<40%, AU-rich) in RNA corresponds to lower base-pairing thermal stability.'
        : 'Balanced G/C and A/U composition in the RNA transcript.';
  } else if (result.gc > 60) {
    contextNote =
      'Elevated GC proportion (>60%), indicating higher hydrogen-bonding and stacking stability; PCR or sequencing of GC-rich templates may require higher denaturation temperatures or additives if local secondary structures form.';
  } else if (result.gc < 40) {
    contextNote =
      'Lower GC proportion (<40%, AT-rich), indicating lower duplex thermal stability; primers targeting AT-rich regions often need slightly longer lengths to reach standard annealing temperatures.';
  }

  return {
    toolTitle: 'GC Content Analyzer',
    hasResults: true,
    concept,
    interpretation: [
      `Tool output: ${result.gc.toFixed(2)}% GC (${result.G} G, ${result.C} C) and ${result.at.toFixed(2)}% ${isRNA ? 'AU' : 'AT'} (${result.A} A, ${tuCount} ${tuBase}) across ${result.len} ${unitLabel}.`,
      `Estimated Tm: ${tmStr}.`,
      `Contextual interpretation: ${contextNote}`,
    ],
    whyItMatters,
    considerations,
  };
}

export function buildPrimerInsights(result: {
  bestPair: {
    ampliconLen: number;
    deltaTm: number;
    potentialHeterodimer: boolean;
    pairScore: number;
    warnings: string[];
    fwd: { length: number; gc: number; tm: number; gcClamp: string; selfComplementary: boolean; potentialHairpin: boolean; score: number };
    rev: { length: number; gc: number; tm: number; gcClamp: string; selfComplementary: boolean; potentialHairpin: boolean; score: number };
  } | null;
  evaluatedFwd: number;
  evaluatedRev: number;
} | null): ScientificInsightContent {
  const concept =
    'PCR primers are short single-stranded oligonucleotides (here 18–25 bp) that flank a target region. Candidate evaluation balances length, GC%, melting temperature (Tm), forward/reverse Tm matching (ΔTm), 3′ GC clamp stability, homopolymer runs, self-complementarity, hairpins, and primer-dimer formation.';
  const whyItMatters =
    'Well-matched forward and reverse primers maximize specific target amplification while minimizing off-target priming, secondary structures, and primer-dimer artifacts.';
  const considerations =
    'This tool ranks candidates heuristically using sequence-derived thresholds (preferred 40–60% GC, 55–65 °C Tm, ΔTm ≤ 2 °C) and does not check off-target genome specificity (e.g., BLAST). Highest-ranked means highest heuristic score among evaluated candidates, not guaranteed experimental optimality.';

  if (!result || !result.bestPair) {
    return {
      toolTitle: 'Primer Designer',
      hasResults: false,
      concept,
      interpretation: [
        'Submit a DNA template (≥40 bp) to evaluate 18–25 bp forward and reverse primer pairs and inspect the top-ranked pair metrics.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const p = result.bestPair;
  const risks: string[] = [];
  if (p.potentialHeterodimer) risks.push('potential heterodimer');
  if (p.fwd.potentialHairpin || p.rev.potentialHairpin) risks.push('hairpin risk');
  if (p.fwd.selfComplementary || p.rev.selfComplementary) risks.push('self-complementarity');

  return {
    toolTitle: 'Primer Designer',
    hasResults: true,
    concept,
    interpretation: [
      `Top-ranked pair scored ${p.pairScore} among ${result.evaluatedFwd} forward × ${result.evaluatedRev} reverse candidates, yielding a ${p.ampliconLen} bp amplicon.`,
      `Forward: ${p.fwd.length} bp, ${p.fwd.gc.toFixed(1)}% GC, Tm ${p.fwd.tm.toFixed(1)} °C, ${p.fwd.gcClamp} 3′ clamp (score ${p.fwd.score}). Reverse: ${p.rev.length} bp, ${p.rev.gc.toFixed(1)}% GC, Tm ${p.rev.tm.toFixed(1)} °C, ${p.rev.gcClamp} 3′ clamp (score ${p.rev.score}).`,
      `Pairing & structure: ΔTm is ${p.deltaTm.toFixed(1)} °C; ${risks.length > 0 ? `flagged for ${risks.join(', ')}` : 'no hairpin, self-dimer, or heterodimer flags detected'}.${p.warnings.length > 0 ? ` Warnings: ${p.warnings.join('; ')}.` : ''}`,
    ],
    whyItMatters,
    considerations,
  };
}

export function buildORFInsights(
  orfs: Array<{ strand: '+' | '-'; frame: string; start: number; end: number; len: number; aaLen: number }> | null
): ScientificInsightContent {
  const concept =
    'An Open Reading Frame (ORF) is a contiguous triplet-codon span starting with a canonical start codon (ATG) and ending at an in-frame stop codon (TAA, TAG, or TGA). Scanning all six reading frames (+1, +2, +3 forward and −1, −2, −3 reverse complement) captures potential coding spans on both DNA strands.';
  const whyItMatters =
    'Six-frame ORF scanning is a foundational step in gene discovery, annotation of uncharacterized sequences, and identifying intact coding regions prior to cloning or translation.';
  const considerations =
    'Not every ORF is a confirmed biological gene: short ORFs frequently occur by chance, and eukaryotic genes may contain introns, alternative start sites, or regulatory features not modeled by simple ATG→Stop scanning. This tool reports only complete ATG→Stop ORFs.';

  if (orfs === null) {
    return {
      toolTitle: 'ORF Finder',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a DNA sequence (≥6 bp) to scan all six reading frames for complete canonical ATG→Stop ORFs.',
      ],
      whyItMatters,
      considerations,
    };
  }

  if (orfs.length === 0) {
    return {
      toolTitle: 'ORF Finder',
      hasResults: true,
      concept,
      interpretation: [
        '0 complete canonical ATG→Stop ORFs were found across the 6 reading frames. The sequence may be too short, lack an in-frame stop codon, or use non-canonical initiation.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const longest = [...orfs].sort((a, b) => b.len - a.len)[0];
  const plusCount = orfs.filter(o => o.strand === '+').length;
  const minusCount = orfs.filter(o => o.strand === '-').length;

  return {
    toolTitle: 'ORF Finder',
    hasResults: true,
    concept,
    interpretation: [
      `Detected ${orfs.length} complete ORF${orfs.length === 1 ? '' : 's'} (${plusCount} on + strand, ${minusCount} on − strand).`,
      `Longest candidate: Frame ${longest.frame} (${longest.strand} strand) at positions ${longest.start}–${longest.end}, spanning ${longest.len} bp (${longest.aaLen} amino acids).`,
      'Longer ORFs are statistically less likely to occur by random chance, making them higher-priority candidates for downstream annotation.',
    ],
    whyItMatters,
    considerations,
  };
}

export function buildRestrictionInsights(
  results: Array<{ name: string; site: string; cut: string; positions: number[]; cutPositions: number[] }> | null,
  seqLength: number
): ScientificInsightContent {
  const concept =
    'Restriction endonucleases recognize specific short DNA motifs (often palindromic 4–8 bp sites) and cleave the phosphodiester backbone at defined offsets, producing blunt ends or 5′/3′ sticky overhangs.';
  const whyItMatters =
    'Restriction mapping guides molecular cloning, vector linearization, diagnostic restriction digests, and gel electrophoresis fragment-size verification.';
  const considerations =
    'Fragment lengths below are computed for a linear DNA molecule using the 5′ top-strand cut positions returned by this scan. Circular plasmids, partial digests, or methylation sensitivity can alter experimental band patterns.';

  if (results === null) {
    return {
      toolTitle: 'Restriction Cut-Site Finder',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a DNA sequence to scan against 15 common restriction enzymes and compute recognition sites, cleavage positions, and linear fragment sizes.',
      ],
      whyItMatters,
      considerations,
    };
  }

  if (results.length === 0) {
    return {
      toolTitle: 'Restriction Cut-Site Finder',
      hasResults: true,
      concept,
      interpretation: [
        `0 recognition sites matched among the 15 supported enzymes across ${seqLength} bp.`,
      ],
      whyItMatters,
      considerations,
    };
  }

  const totalCuts = results.reduce((sum, r) => sum + r.cutPositions.length, 0);
  const allCuts = Array.from(new Set(results.flatMap(r => r.cutPositions))).sort((a, b) => a - b);
  const fragments: number[] = [];
  if (seqLength > 0 && allCuts.length > 0) {
    let prev = 0;
    for (const c of allCuts) {
      if (c > prev && c <= seqLength) {
        fragments.push(c - prev);
        prev = c;
      }
    }
    if (prev < seqLength) fragments.push(seqLength - prev);
  }
  const topEnzymes = results
    .slice(0, 4)
    .map(r => `${r.name} (${r.site}, ${r.positions.length}× at ${r.positions.slice(0, 3).join(', ')})`)
    .join('; ');

  return {
    toolTitle: 'Restriction Cut-Site Finder',
    hasResults: true,
    concept,
    interpretation: [
      `Matched ${results.length} enzyme${results.length === 1 ? '' : 's'} (${totalCuts} total cut site${totalCuts === 1 ? '' : 's'}): ${topEnzymes}${results.length > 4 ? '; …' : '.'}`,
      fragments.length > 0
        ? `Combined linear digest across ${seqLength} bp yields ${fragments.length} fragment${fragments.length === 1 ? '' : 's'}: ${fragments.slice(0, 8).join(' bp, ')} bp${fragments.length > 8 ? ', …' : ''}.`
        : 'Cut positions recorded for matching recognition motifs.',
    ],
    whyItMatters,
    considerations,
  };
}

export function buildRCInsights(
  result: { orig: string; rev: string; comp: string; rc: string } | null
): ScientificInsightContent {
  const concept =
    'Double-stranded DNA is antiparallel and complementary (A pairs with T; G pairs with C). The reverse complement converts a 5′→3′ sense strand into the 5′→3′ sequence of its complementary strand.';
  const whyItMatters =
    'Reverse complementing is essential for designing reverse PCR primers, orienting sequencing reads, and matching probes or motifs on the opposite DNA strand.';
  const considerations =
    'Complementing alone yields a 3′→5′ strand; reversing alone preserves the same base identity backwards. Only reverse complementation produces the biologically readable 5′→3′ opposite strand.';

  if (!result) {
    return {
      toolTitle: 'Reverse Complement',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a DNA sequence to inspect its 3′→5′ complement, reversed string, and 5′→3′ reverse complement.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const isPalindrome = result.orig.length > 0 && result.orig === result.rc;
  return {
    toolTitle: 'Reverse Complement',
    hasResults: true,
    concept,
    interpretation: [
      `Computed 5′→3′ reverse complement across ${result.orig.length} bp.`,
      isPalindrome
        ? 'Self-complementary palindrome detected: the 5′→3′ sequence equals its own reverse complement (characteristic of many restriction sites and hairpin stems).'
        : 'The output represents the 5′→3′ antiparallel partner strand.',
    ],
    whyItMatters,
    considerations,
  };
}

export function buildTranslationInsights(
  result: { codons: { codon: string; aa: string }[]; aaCount: number; remainder: number } | null
): ScientificInsightContent {
  const concept =
    'Translation decodes consecutive nucleotide triplets (codons) in reading frame +1 into amino acids using the standard genetic code, halting when an in-frame stop codon (TAA, TAG, or TGA) is reached.';
  const whyItMatters =
    'Translating nucleotide sequences enables verification of reading-frame integrity, premature stop mutations, and predicted polypeptide length.';
  const considerations =
    'This tool translates frame +1 only using the standard nuclear genetic code and stops at the first in-frame termination codon. Non-standard organellar codes or frameshifts are not applied.';

  if (!result) {
    return {
      toolTitle: 'Protein Translation',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a coding DNA sequence (≥3 bp) to translate Frame +1 codons and check for stop-codon termination.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const hasStop = result.codons.some(c => c.aa === 'Stop');
  const startsMet = result.codons[0]?.aa === 'Met';
  return {
    toolTitle: 'Protein Translation',
    hasResults: true,
    concept,
    interpretation: [
      `Translated ${result.aaCount} amino acid${result.aaCount === 1 ? '' : 's'} from ${result.codons.length} evaluated codon${result.codons.length === 1 ? '' : 's'}.`,
      `Initiation & termination: ${startsMet ? 'begins with ATG (Met)' : `starts with ${result.codons[0]?.codon} (${result.codons[0]?.aa})`}; ${hasStop ? 'terminated at an in-frame Stop codon' : 'no in-frame Stop codon encountered'}.`,
      result.remainder > 0
        ? `${result.remainder} trailing base${result.remainder === 1 ? '' : 's'} ignored (incomplete triplet).`
        : 'Zero trailing ungrouped bases.',
    ],
    whyItMatters,
    considerations,
  };
}

export function buildCodonInsights(
  result: { table: Array<{ codon: string; aa: string; count: number; pct: string }>; total: number; remainder: number } | null
): ScientificInsightContent {
  const concept =
    'Because 64 triplet codons encode 20 amino acids plus 3 stop signals, most amino acids are encoded by multiple synonymous codons. Codon usage analysis summarizes how often each triplet appears in Frame +1.';
  const whyItMatters =
    'Codon composition helps assess translational bias, identify rare codons before heterologous protein expression, and inspect GC3/wobble-position trends.';
  const considerations =
    'Frequencies shown reflect only the submitted sequence in Frame +1 (excluding trailing incomplete bases), not a species-wide reference codon usage table.';

  if (!result) {
    return {
      toolTitle: 'Codon Usage',
      hasResults: false,
      concept,
      interpretation: [
        'Submit a coding DNA sequence (≥3 bp) to tabulate observed codon counts and relative frequencies.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const top = result.table[0];
  return {
    toolTitle: 'Codon Usage',
    hasResults: true,
    concept,
    interpretation: [
      `Analyzed ${result.total} complete Frame +1 codons across ${result.table.length} distinct codon triplets.`,
      top
        ? `Most frequent codon: ${top.codon} (${top.aa}), occurring ${top.count}× (${top.pct}% of total codons).`
        : 'No complete codons found.',
      result.remainder > 0
        ? `${result.remainder} trailing base${result.remainder === 1 ? '' : 's'} excluded as an incomplete codon.`
        : 'Sequence length is an exact multiple of 3.',
    ],
    whyItMatters,
    considerations,
  };
}

export function buildMotifInsights(
  results: Array<{
    name: string;
    pattern: string;
    hits: Array<{ position: number; frame?: string }>;
    rc_hits: Array<{ position: number; frame?: string }>;
  }> | null
): ScientificInsightContent {
  const concept =
    'Motif scanning searches DNA for exact or IUPAC-degenerate sequence patterns (e.g., R=A/G, Y=C/T, N=any base) across both the submitted (+) strand and its reverse-complement (−) strand.';
  const whyItMatters =
    'Motif detection helps locate transcription factor binding sites, TATA/CAAT boxes, polyadenylation signals, and conserved regulatory elements.';
  const considerations =
    'Short or highly degenerate motifs occur frequently by chance; sequence hits indicate pattern presence rather than experimentally confirmed protein binding.';

  if (results === null) {
    return {
      toolTitle: 'Motif Finder',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a DNA sequence and select preset motifs or a custom IUPAC pattern to scan both strands.',
      ],
      whyItMatters,
      considerations,
    };
  }

  if (results.length === 0) {
    return {
      toolTitle: 'Motif Finder',
      hasResults: true,
      concept,
      interpretation: ['0 motif hits were detected on either strand under the current mismatch setting.'],
      whyItMatters,
      considerations,
    };
  }

  const plusTotal = results.reduce((s, r) => s + r.hits.length, 0);
  const minusTotal = results.reduce((s, r) => s + r.rc_hits.length, 0);
  const summary = results
    .slice(0, 3)
    .map(r => `${r.name} (+:${r.hits.length}, −:${r.rc_hits.length})`)
    .join('; ');

  return {
    toolTitle: 'Motif Finder',
    hasResults: true,
    concept,
    interpretation: [
      `Detected ${plusTotal} forward (+) and ${minusTotal} reverse-complement (−) strand hits across ${results.length} matched motif${results.length === 1 ? '' : 's'}.`,
      `Top matches: ${summary}${results.length > 3 ? '; …' : '.'}`,
    ],
    whyItMatters,
    considerations,
  };
}

export function buildAlignInsights(
  result: { a1: string; a2: string; mid: string; score: number; identity: string; matches: number } | null
): ScientificInsightContent {
  const concept =
    'Needleman–Wunsch global alignment finds the highest-scoring end-to-end pairing of two DNA sequences using dynamic programming (Match +1, Mismatch −1, Linear Gap −2).';
  const whyItMatters =
    'Global pairwise alignment quantifies nucleotide conservation, identifies substitutions and indels, and compares amplicons or homologous gene segments of similar length.';
  const considerations =
    'Global alignment forces end-to-end pairing (up to 200 bp per sequence here). Significantly different-length sequences may accumulate terminal gap penalties where local alignment would be more appropriate.';

  if (!result) {
    return {
      toolTitle: 'Sequence Alignment',
      hasResults: false,
      concept,
      interpretation: [
        'Enter two DNA sequences (≤200 bp each) to compute global alignment score, percent identity, and gap positions.',
      ],
      whyItMatters,
      considerations,
    };
  }

  const gaps = (result.a1.match(/-/g) || []).length + (result.a2.match(/-/g) || []).length;
  return {
    toolTitle: 'Sequence Alignment',
    hasResults: true,
    concept,
    interpretation: [
      `Global alignment achieved ${result.identity}% identity (${result.matches} matching positions out of ${result.a1.length} aligned columns) with score ${result.score}.`,
      `Gap summary: ${gaps} total gap position${gaps === 1 ? '' : 's'} introduced across both sequences.`,
    ],
    whyItMatters,
    considerations,
  };
}

export function buildMWInsights(
  result: {
    A?: number;
    T?: number;
    U?: number;
    G?: number;
    C?: number;
    len: number;
    ssMW?: string;
    dsMW?: string;
    ssMWNum?: number;
    dsMWNum?: number;
    mw?: string;
    mwNum?: number;
    seqType?: 'DNA' | 'RNA' | 'Protein';
  } | null
): ScientificInsightContent {
  const concept =
    'DNA molecular weight sums the anhydrous residue masses of deoxyribonucleotide monophosphates (dAMP, dTMP, dGMP, dCMP) with an end-group adjustment (−61.96 Da) for unmodified linear 5′-OH/3′-OH strands. dsDNA weight adds the exact complementary strand.';
  const whyItMatters =
    'Accurate molecular weight values are used to convert between mass (ng/µL) and molarity (nM or pmol) during PCR, cloning, and library preparation.';
  const considerations =
    'Values assume unmodified linear DNA without 5′ phosphates, fluorescent dyes, or methylated bases; circular or modified constructs will differ slightly.';

  if (!result) {
    return {
      toolTitle: 'Molecular Weight',
      hasResults: false,
      concept,
      interpretation: [
        'Enter a DNA sequence to compute single-stranded (ssDNA) and double-stranded (dsDNA) molecular weights in Da and kDa.',
      ],
      whyItMatters,
      considerations,
    };
  }

  if (result.seqType === 'Protein' && result.mwNum !== undefined) {
    return {
      toolTitle: 'Molecular Weight',
      hasResults: true,
      concept,
      interpretation: [
        `For ${result.len} amino acids: polypeptide MW = ${result.mw} Da (${(result.mwNum / 1000).toFixed(2)} kDa, including terminal H₂O).`,
        'Useful for estimating SDS-PAGE migration band position and molar protein concentration.',
      ],
      whyItMatters,
      considerations:
        'Protein MW uses average neutral amino acid residue masses (+18.015 Da for N/C-termini) without post-translational modifications or disulfide adjustments.',
    };
  }

  if (result.seqType === 'RNA' && result.ssMWNum !== undefined) {
    return {
      toolTitle: 'Molecular Weight',
      hasResults: true,
      concept,
      interpretation: [
        `For ${result.len} nt: ssRNA = ${result.ssMW} Da (${(result.ssMWNum / 1000).toFixed(2)} kDa).`,
        `Base composition: ${(result.A ?? 0) + (result.G ?? 0)} purines (A+G) and ${(result.U ?? 0) + (result.C ?? 0)} pyrimidines (U+C).`,
      ],
      whyItMatters,
      considerations,
    };
  }

  const purines = (result.A ?? 0) + (result.G ?? 0);
  const pyrimidines = (result.T ?? 0) + (result.C ?? 0);
  return {
    toolTitle: 'Molecular Weight',
    hasResults: true,
    concept,
    interpretation: [
      `For ${result.len} bp: ssDNA = ${result.ssMW} Da (${((result.ssMWNum ?? 0) / 1000).toFixed(2)} kDa); dsDNA = ${result.dsMW} Da (${((result.dsMWNum ?? 0) / 1000).toFixed(2)} kDa).`,
      `Base composition: ${purines} purines (A+G) and ${pyrimidines} pyrimidines (T+C) on the input strand.`,
    ],
    whyItMatters,
    considerations,
  };
}
