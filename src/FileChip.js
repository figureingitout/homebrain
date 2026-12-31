import { View } from 'react-native';
import { Icon, IconButton, T } from './ui';
import { useTheme } from './theme';

const KINDS = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint', web: 'Web page', html: 'Web page', text: 'Text' };

export function FileChip({ file, onRemove }) {
  const t = useTheme();
  const about = [KINDS[file.kind] || 'File', file.pages && (file.pages === 1 ? '1 page' : file.pages + ' pages')].filter(Boolean).join(', ');
  return (
    <View style={{ maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingLeft: 12, paddingRight: onRemove ? 2 : 14, paddingVertical: 6, borderRadius: 16, backgroundColor: t.raise }}>
      <Icon name={file.kind === 'web' ? 'search' : 'file'} size={22} color={t.ink} />
      <View style={{ flexShrink: 1 }}>
        <T bold numberOfLines={1} style={{ fontSize: 15, lineHeight: 20 }}>{file.name}</T>
        <T mut style={{ fontSize: 14, lineHeight: 18 }}>{file.note ? about + '. ' + file.note : about}</T>
      </View>
      {onRemove && <IconButton icon="close" label={'Remove ' + file.name} iconSize={18} color={t.mut} onPress={onRemove} />}
    </View>
  );
}
