import * as SecureStore from 'expo-secure-store';
import { resetAiBlocks } from '@/services/ai/aiClient';

const GEMINI_KEY_ID = 'media_studio_gemini_api_key';

export const saveGeminiApiKey = async (key: string): Promise<void> => {
  const trimmed = key.trim();
  if (!trimmed) {
    await SecureStore.deleteItemAsync(GEMINI_KEY_ID);
    resetAiBlocks();
    return;
  }
  await SecureStore.setItemAsync(GEMINI_KEY_ID, trimmed);
  resetAiBlocks();
};

export const getGeminiApiKey = async (): Promise<string | null> => {
  return SecureStore.getItemAsync(GEMINI_KEY_ID);
};

export const hasGeminiApiKey = async (): Promise<boolean> => {
  const key = await SecureStore.getItemAsync(GEMINI_KEY_ID);
  return !!key && key.trim().length > 0;
};

export const deleteGeminiApiKey = async (): Promise<void> => {
  await SecureStore.deleteItemAsync(GEMINI_KEY_ID);
  resetAiBlocks();
};
