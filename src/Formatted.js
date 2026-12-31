import { createContext, memo, useContext } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { parseBlocks, parseInline } from './markdown';
import { citationPieces, siteName } from './search';
import { IconButton, T } from './ui';
import { useTheme } from './theme';

const Sources = createContext(null);

function Inline({ text }) {
  const t = useTheme();
  const sources = useContext(Sources);
  return parseInline(text).map((p, i) => {
    if (p.type === 'plain') {
      return citationPieces(p.text, sources).map((c, j) => (c.url
        ? <T key={i + '-' + j} accessibilityRole="link" accessibilityLabel={'Source ' + c.n + ', ' + siteName(c.url)} onPress={() => Linking.openURL(c.url).catch(() => {})} style={{ fontSize: 14, fontWeight: '700', color: t.good }}>{' ' + c.n + ' '}</T>
        : c));
    }
    if (p.type === 'bold') return <T key={i} style={{ fontWeight: '700' }}><Inline text={p.text} /></T>;
    if (p.type === 'italic') return <T key={i} style={{ fontStyle: 'italic' }}>{p.text}</T>;
    if (p.type === 'code') return <T key={i} style={{ fontFamily: 'Menlo', fontSize: 15, backgroundColor: t.raise }}>{p.text}</T>;
    return <T key={i} accessibilityRole="link" onPress={() => Linking.openURL(p.url).catch(() => {})} style={{ textDecorationLine: 'underline' }}>{p.text}</T>;
  });
}

// Shows an answer with its formatting.
export const Formatted = memo(function Formatted({ text, sources }) {
  const t = useTheme();
  return (
    <Sources.Provider value={sources}><View style={{ gap: 12 }}>
      {parseBlocks(text).map((b, i) => {
        if (b.type === 'rule') return <View key={i} style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line }} />;
        if (b.type === 'heading') return <T key={i} selectable accessibilityRole="header" style={{ fontSize: 19, fontWeight: '700', marginTop: 4 }}><Inline text={b.text} /></T>;
        if (b.type === 'quote') return <T key={i} selectable mut style={{ fontStyle: 'italic', paddingLeft: 14 }}><Inline text={b.text} /></T>;
        if (b.type === 'item') {
          return (
            <View key={i} style={{ flexDirection: 'row', paddingLeft: b.depth * 18, marginTop: i ? -4 : 0 }}>
              <T mut style={{ minWidth: 24 }}>{b.mark + ' '}</T>
              <T selectable style={{ flex: 1 }}><Inline text={b.text} /></T>
            </View>
          );
        }
        if (b.type === 'code') {
          return (
            <View key={i} style={{ backgroundColor: t.surf, borderRadius: 16, overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16 }}>
                <T mut style={{ fontSize: 14 }}>{b.lang || 'code'}</T>
                <IconButton icon="copy" label="Copy code" iconSize={19} color={t.mut} onPress={() => Clipboard.setStringAsync(b.text)} />
              </View>
              <ScrollView horizontal contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 14 }}>
                <T selectable style={{ fontFamily: 'Menlo', fontSize: 14, lineHeight: 21 }}>{b.text}</T>
              </ScrollView>
            </View>
          );
        }
        if (b.type === 'table') {
          const cols = Math.max(...b.rows.map((r) => r.length));
          return (
            <ScrollView key={i} horizontal={cols > 2} style={{ backgroundColor: t.surf, borderRadius: 16 }} contentContainerStyle={cols > 2 ? null : { width: '100%' }}>
              <View style={{ paddingHorizontal: 16, paddingVertical: 4, flex: 1 }}>
                {b.rows.map((r, y) => (
                  <View key={y} style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderTopWidth: y ? StyleSheet.hairlineWidth : 0, borderTopColor: t.line }}>
                    {Array.from({ length: cols }, (_, x) => <T key={x} selectable bold={!y} style={[{ fontSize: 16, lineHeight: 22 }, cols > 2 ? { width: 128 } : { flex: 1 }]}><Inline text={r[x] || ''} /></T>)}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        }
        return <T key={i} selectable><Inline text={b.text} /></T>;
      })}
    </View></Sources.Provider>
  );
});
