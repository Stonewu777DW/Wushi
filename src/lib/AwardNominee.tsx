// How a nominee looks everywhere in the awards: its picture (its photo, else the member's face) and the ballot tile.
import type { ReactNode } from 'react';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from './Avatar';
import { pictureOf, type Nominee, type ProofMemory } from './awards';
import { useMediaUrl } from './media';
import type { Member } from './members';
import { Text } from './Text';
import { colors, ui } from './ui';

// Fills its box. The box sets the size.
export function NomineePicture({ photo, member, name, style }: { photo?: ProofMemory; member?: Member; name: string; style: StyleProp<ViewStyle> }) {
  const url = useMediaUrl(photo && (photo.thumb_path ?? photo.path));
  return (
    <View style={[{ backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      {url ? (
        <Image source={{ uri: url }} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />
      ) : member ? (
        <Avatar url={member.avatar_url} name={name} size={56} />
      ) : (
        <Icon name="trophy-outline" size={28} color={colors.muted} />
      )}
    </View>
  );
}

export function NomineeTile({ nominee, member, picked = false, corner, children }: { nominee: Nominee; member?: Member; picked?: boolean; corner?: ReactNode; children?: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ borderRadius: 14, borderWidth: 2, padding: 2, borderColor: picked ? colors.accent : 'transparent' }}>
        <NomineePicture photo={pictureOf(nominee)} member={member} name={nominee.name} style={{ aspectRatio: 4 / 3, borderRadius: 10 }} />
        {corner && <View style={{ position: 'absolute', top: 8, right: 8 }}>{corner}</View>}
      </View>
      <View style={{ paddingHorizontal: 4, gap: 2 }}>
        <Text style={{ fontWeight: '700' }}>{nominee.name}</Text>
        {nominee.why && <Text style={ui.muted}>{nominee.why}</Text>}
        {children}
      </View>
    </View>
  );
}
