import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { theme as C } from '../theme';
import { type ScientificInsightContent } from '../services/scientificInsights';
import { LucideIcon } from './LucideIcon';

interface ScientificInsightsPanelProps {
  insight: ScientificInsightContent;
  testID?: string;
}

export function ScientificInsightsPanel({ insight, testID = 'scientific-insights-panel' }: ScientificInsightsPanelProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const [expanded, setExpanded] = useState(true);
  const isOpen = isDesktop ? true : expanded;

  return (
    <View testID={testID} style={[styles.panel, isDesktop ? styles.panelDesktop : styles.panelMobile]}>
      <TouchableOpacity
        testID={`${testID}-toggle`}
        style={styles.header}
        onPress={() => {
          if (!isDesktop) setExpanded(v => !v);
        }}
        activeOpacity={isDesktop ? 1 : 0.8}
        disabled={isDesktop}
      >
        <View style={styles.headerLeft}>
          <View style={styles.headerIcon}>
            <LucideIcon name="microscope" size={15} color={C.onNavy} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>SCIENTIFIC INSIGHTS</Text>
            <Text style={styles.title} numberOfLines={1}>{insight.toolTitle}</Text>
          </View>
        </View>
        <View style={[styles.statusBadge, insight.hasResults ? styles.statusLive : styles.statusGuide]}>
          <Text style={[styles.statusText, { color: insight.hasResults ? C.accent2 : C.navyMuted }]}>
            {insight.hasResults ? 'LIVE INTERPRETATION' : 'CONCEPT GUIDE'}
          </Text>
        </View>
        {!isDesktop && (
          <LucideIcon name={isOpen ? 'chevronUp' : 'chevronDown'} size={16} color={C.navyMuted} />
        )}
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.body}>
          <View style={styles.section}>
            <View style={styles.secHeader}>
              <LucideIcon name="info" size={14} color={C.accent} />
              <Text style={styles.secTitle}>Understand the Concept</Text>
            </View>
            <Text style={styles.secText}>{insight.concept}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <View style={styles.secHeader}>
              <LucideIcon name="barChart" size={14} color={C.accent2} />
              <Text style={styles.secTitle}>Interpret Your Results</Text>
            </View>
            <View style={{ gap: 6 }}>
              {insight.interpretation.map((line, i) => (
                <Text key={i} style={[styles.secText, insight.hasResults && i === 0 && styles.highlightLine]}>
                  {line}
                </Text>
              ))}
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <View style={styles.secHeader}>
              <LucideIcon name="sparkles" size={14} color={C.accent} />
              <Text style={styles.secTitle}>Why It Matters</Text>
            </View>
            <Text style={styles.secText}>{insight.whyItMatters}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <View style={styles.secHeader}>
              <LucideIcon name="alert" size={14} color={C.gold} />
              <Text style={styles.secTitle}>Important Considerations</Text>
            </View>
            <Text style={styles.secText}>{insight.considerations}</Text>
          </View>

          <Text style={styles.disclaimer}>
            Reference guidance only — computed interpretations reflect tool outputs and are not clinical advice.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: C.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
  },
  panelDesktop: {
    width: 340,
    flexShrink: 0,
    alignSelf: 'flex-start',
  },
  panelMobile: {
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: C.navy,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: C.navySurface,
    borderWidth: 1,
    borderColor: C.navyBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: '700',
    color: '#7dd3fc',
    letterSpacing: 0.9,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: C.onNavy,
  },
  statusBadge: {
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
  },
  statusLive: {
    backgroundColor: 'rgba(15,118,110,0.22)',
    borderColor: '#14b8a6',
  },
  statusGuide: {
    backgroundColor: C.navySurface,
    borderColor: C.navyBorder,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  body: {
    padding: 14,
    gap: 11,
  },
  section: {
    gap: 5,
  },
  secHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  secTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: C.white,
  },
  secText: {
    fontSize: 12,
    color: C.text,
    lineHeight: 18,
  },
  highlightLine: {
    fontWeight: '600',
    color: C.white,
  },
  divider: {
    height: 1,
    backgroundColor: C.border,
  },
  disclaimer: {
    fontSize: 10,
    color: C.muted,
    fontStyle: 'italic',
    marginTop: 2,
  },
});
