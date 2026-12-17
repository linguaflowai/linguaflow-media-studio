import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { CoverArtPayload, MediaKind } from '@/types/media';

interface CoverArtPickerProps {
  kind: MediaKind;
  currentCoverUri?: string | null;
  onChangeCover: (payload: CoverArtPayload | null, previewUri: string | null) => void;
}

export const CoverArtPicker: React.FC<CoverArtPickerProps> = ({
  kind,
  currentCoverUri,
  onChangeCover,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const [processing, setProcessing] = useState(false);

  const normalizeCoverAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    setProcessing(true);
    try {
      const size = Math.min(asset.width || 800, asset.height || 800);
      const originX = Math.max(0, Math.floor(((asset.width || size) - size) / 2));
      const originY = Math.max(0, Math.floor(((asset.height || size) - size) / 2));

      const actions: ImageManipulator.Action[] = [];
      if (asset.width && asset.height && asset.width !== asset.height) {
        actions.push({
          crop: {
            originX,
            originY,
            width: size,
            height: size,
          },
        });
      }
      actions.push({ resize: { width: 800, height: 800 } });

      const manipulated = await ImageManipulator.manipulateAsync(
        asset.uri,
        actions,
        {
          compress: 0.88,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        }
      );

      onChangeCover(
        {
          base64OrUri: manipulated.base64 || manipulated.uri,
          mimeType: 'image/jpeg',
          removeExisting: false,
        },
        manipulated.uri
      );
    } finally {
      setProcessing(false);
    }
  };

  const handlePickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t('common.error'), t('metadata.coverArt.pickGallery'));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aaspect:[1, 1],
      quality: 0.9,
    });

    if (!result.canceled && result.assets[0]) {
      await normalizeCoverAsset(result.assets[0]);
    }
  };

  const handleTakePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t('common.error'), t('metadata.coverArt.takePhoto'));
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect:[1, 1],
      quality: 0.9,
    });

    if (!result.canceled && result.assets[0]) {
      await normalizeCoverAsset(result.assets[0]);
    }
  };

  const handleRemoveCover = () => {
    onChangeCover(
      {
        base64OrUri: '',
        mimeType: 'image/jpeg',
        removeExisting: true,
      },
      null
    );
  };

  if (kind !== 'audio') {
    return (
      <View
        style={[
          styles.unsupportedBox,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.borderRadius,
          },
        ]}
      >
        <Ionicons
          name="information-circle-outline"
          size={18}
          color={theme.colors.textMuted}
        />
        <Text
          style={{
            color: theme.colors.textMuted,
            fontSize: scaledFont(13),
            flex: 1,
          }}
        >
          {t('metadata.coverArt.videoUnsupported')}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.borderRadius,
        },
      ]}
    >
      <Text
        style={{
          color: theme.colors.text,
          fontSize: scaledFont(15),
          fontWeight: '700',
          marginBottom: 12,
        }}
      >
        {t('metadata.coverArt.title')}
      </Text>

      <View style={styles.row}>
        <View
          style={[
            styles.previewBox,
            {
              backgroundColor: theme.colors.background,
              borderColor: theme.colors.border,
              borderRadius: Math.max(8, theme.borderRadius - 2),
            },
          ]}
        >
          {processing ? (
            <ActivityIndicator color={theme.colors.primary} />
          ) : currentCoverUri ? (
            <Image
              source={{ uri: currentCoverUri }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <Ionicons
              name="disc-outline"
              size={44}
              color={theme.colors.textMuted}
            />
          )}
        </View>

        <View style={styles.actionsCol}>
          <TouchableOpacity
            onPress={handlePickGallery}
            disabled={processing}
            style={[
              styles.actionBtn,
              {
                backgroundColor: theme.colors.primary,
                borderRadius: Math.max(8, theme.borderRadius - 4),
              },
            ]}
          >
            <Ionicons
              name="images-outline"
              size={17}
              color={theme.colors.primaryContrast}
            />
            <Text
              style={{
                color: theme.colors.primaryContrast,
                fontSize: scaledFont(13),
                fontWeight: '600',
              }}
            >
              {t('metadata.coverArt.pickGallery')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleTakePhoto}
            disabled={processing}
            style={[
              styles.actionBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderWidth: 1,
                borderRadius: Math.max(8, theme.borderRadius - 4),
              },
            ]}
          >
            <Ionicons name="camera-outline" size={17} color={theme.colors.text} />
            <Text
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(13),
                fontWeight: '600',
              }}
            >
              {t('metadata.coverArt.takePhoto')}
            </Text>
          </TouchableOpacity>

          {currentCoverUri && (
            <TouchableOpacity
              onPress={handleRemoveCover}
              disabled={processing}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: 'transparent',
                  borderColor: theme.colors.danger,
                  borderWidth: 1,
                  borderRadius: Math.max(8, theme.borderRadius - 4),
                },
              ]}
            >
              <Ionicons
                name="trash-outline"
                size={16}
                color={theme.colors.danger}
              />
              <Text
                style={{
                  color: theme.colors.danger,
                  fontSize: scaledFont(13),
                  fontWeight: '600',
                }}
              >
                {t('metadata.coverArt.remove')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};
const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  unsupportedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  previewBox: {
    width: 112,
    height: 112,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  actionsCol: {
    flex: 1,
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
});
