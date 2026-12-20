import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { MediaItem, RepeatMode } from '@/types/media';
import { recordMediaPlayback } from '@/database/mediaRepository';

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0] as const;

interface PlayerContextValue {
  currentItem: MediaItem | null;
  queue: MediaItem[];
  currentIndex: number;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  playbackSpeed: number;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  isPlayerModalVisible: boolean;
  editorTargetItem: MediaItem | null;
  metadataTargetItem: MediaItem | null;
  playItem: (item: MediaItem, contextQueue?: MediaItem[]) => void;
  enqueueItem: (item: MediaItem) => void;
  removeFromQueue: (id: string) => void;
  clearQueue: () => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackProgress: (positionMs: number, durationMs?: number) => void;
  seekRequestMs: number | null;
  requestSeek: (ms: number) => void;
  clearSeekRequest: () => void;
  playNext: () => void;
  playPrevious: () => void;
  handleTrackEnded: () => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  setPlaybackSpeed: (speed: number) => void;
  openPlayerModal: () => void;
  closePlayerModal: () => void;
  openInEditor: (item: MediaItem) => void;
  openInMetadataEditor: (item: MediaItem | null) => void;
  syncUpdatedMediaItem: (updated: MediaItem) => void;
}

const PlayerContext = createContext<PlayerContextValue | undefined>(undefined);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [positionMs, setPositionMs] = useState<number>(0);
  const [durationMs, setDurationMs] = useState<number>(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [shuffleEnabled, setShuffleEnabled] = useState<boolean>(false);
  const [isPlayerModalVisible, setIsPlayerModalVisible] = useState<boolean>(false);
  const [seekRequestMs, setSeekRequestMs] = useState<number | null>(null);
  const [editorTargetItem, setEditorTargetItem] = useState<MediaItem | null>(null);
  const [metadataTargetItem, setMetadataTargetItem] = useState<MediaItem | null>(null);

  const currentItem = useMemo(() => {
    if (currentIndex < 0 || currentIndex >= queue.length) return null;
    return queue[currentIndex];
  }, [queue, currentIndex]);

  const playItem = useCallback(
    (item: MediaItem, contextQueue?: MediaItem[]) => {
      let nextQueue: MediaItem[];
      let idx: number;

      if (contextQueue && contextQueue.length > 0) {
        // Ausdrücklich übergebene Liste ersetzt die Warteschlange (z. B. Editor-Vorschau).
        nextQueue = [...contextQueue];
        idx = nextQueue.findIndex((entry) => entry.id === item.id);
        if (idx < 0) {
          nextQueue.unshift(item);
          idx = 0;
        }
      } else {
        // Einzelne Datei: Warteschlange bleibt erhalten, sie wird nur manuell gefüllt.
        const existingIdx = queue.findIndex((entry) => entry.id === item.id);
        if (existingIdx >= 0) {
          nextQueue = queue;
          idx = existingIdx;
        } else if (currentIndex < 0 || currentIndex >= queue.length) {
          nextQueue = [item, ...queue];
          idx = 0;
        } else {
          nextQueue = [...queue];
          idx = currentIndex + 1;
          nextQueue.splice(idx, 0, item);
        }
      }

      setQueue(nextQueue);
      setCurrentIndex(idx);
      setPositionMs(0);
      setDurationMs(item.durationMs || 0);
      setIsPlaying(true);
      setIsPlayerModalVisible(true);
      recordMediaPlayback(item.id).catch(() => {});
    },
    [queue, currentIndex]
  );

  const enqueueItem = useCallback((item: MediaItem) => {
    setQueue((prev) => {
      if (prev.length === 0) {
        setCurrentIndex(0);
        setDurationMs(item.durationMs || 0);
        return [item];
      }
      if (prev.some((existing) => existing.id === item.id)) {
        return prev;
      }
      return [...prev, item];
    });
  }, []);

  const removeFromQueue = useCallback(
    (id: string) => {
      setQueue((prev) => {
        const removeIdx = prev.findIndex((item) => item.id === id);
        if (removeIdx < 0) return prev;
        const next = prev.filter((item) => item.id !== id);
        if (next.length === 0) {
          setCurrentIndex(-1);
          setIsPlaying(false);
          setPositionMs(0);
          setDurationMs(0);
        } else if (removeIdx < currentIndex) {
          setCurrentIndex((i) => Math.max(0, i - 1));
        } else if (removeIdx === currentIndex) {
          const clamped = Math.min(removeIdx, next.length - 1);
          setCurrentIndex(clamped);
          setPositionMs(0);
          setDurationMs(next[clamped].durationMs || 0);
        }
        return next;
      });
    },
    [currentIndex]
  );

  const clearQueue = useCallback(() => {
    setQueue([]);
    setCurrentIndex(-1);
    setIsPlaying(false);
    setPositionMs(0);
    setDurationMs(0);
    setIsPlayerModalVisible(false);
  }, []);

  const togglePlayPause = useCallback(() => {
    if (!currentItem) return;
    setIsPlaying((prev) => !prev);
  }, [currentItem]);

  const setPlaybackProgress = useCallback((pos: number, dur?: number) => {
    setPositionMs(Math.max(0, pos));
    if (typeof dur === 'number' && dur > 0) {
      setDurationMs(dur);
    }
  }, []);

  const requestSeek = useCallback((ms: number) => {
    const safeMs = Math.max(0, ms);
    setPositionMs(safeMs);
    setSeekRequestMs(safeMs);
  }, []);

  const clearSeekRequest = useCallback(() => {
    setSeekRequestMs(null);
  }, []);
  const jumpToIndex = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= queue.length) return;
      const target = queue[targetIdx];
      setCurrentIndex(targetIdx);
      setPositionMs(0);
      setDurationMs(target.durationMs || 0);
      setIsPlaying(true);
      recordMediaPlayback(target.id).catch(() => {});
    },
    [queue]
  );

  const playNext = useCallback(() => {
    if (queue.length === 0) return;
    if (shuffleEnabled && queue.length > 1) {
      let randIdx = currentIndex;
      while (randIdx === currentIndex) {
        randIdx = Math.floor(Math.random() * queue.length);
      }
      jumpToIndex(randIdx);
      return;
    }

    const nextIdx = currentIndex + 1;
    if (nextIdx < queue.length) {
      jumpToIndex(nextIdx);
    } else if (repeatMode === 'all') {
      jumpToIndex(0);
    } else {
      setIsPlaying(false);
    }
  }, [queue.length, shuffleEnabled, currentIndex, jumpToIndex, repeatMode]);

  const playPrevious = useCallback(() => {
    if (queue.length === 0) return;
    if (positionMs > 3000) {
      requestSeek(0);
      return;
    }
    const prevIdx = currentIndex - 1;
    if (prevIdx >= 0) {
      jumpToIndex(prevIdx);
    } else if (repeatMode === 'all') {
      jumpToIndex(queue.length - 1);
    } else {
      requestSeek(0);
    }
  }, [queue.length, positionMs, requestSeek, currentIndex, jumpToIndex, repeatMode]);

  const handleTrackEnded = useCallback(() => {
    if (repeatMode === 'one' && currentItem) {
      requestSeek(0);
      setIsPlaying(true);
      return;
    }
    playNext();
  }, [repeatMode, currentItem, requestSeek, playNext]);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => {
      if (prev === 'off') return 'all';
      if (prev === 'all') return 'one';
      return 'off';
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffleEnabled((prev) => !prev);
  }, []);

  const openPlayerModal = useCallback(() => {
    if (currentItem) setIsPlayerModalVisible(true);
  }, [currentItem]);

  const closePlayerModal = useCallback(() => {
    setIsPlayerModalVisible(false);
  }, []);

  const openInEditor = useCallback((item: MediaItem) => {
    setIsPlaying(false);
    setIsPlayerModalVisible(false);
    setEditorTargetItem(item);
  }, []);

  const openInMetadataEditor = useCallback((item: MediaItem | null) => {
    setMetadataTargetItem(item);
  }, []);

  const syncUpdatedMediaItem = useCallback((updated: MediaItem) => {
    setQueue((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    setEditorTargetItem((prev) => (prev?.id === updated.id ? updated : prev));
    setMetadataTargetItem((prev) => (prev?.id === updated.id ? updated : prev));
  }, []);

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentItem,
      queue,
      currentIndex,
      isPlaying,
      positionMs,
      durationMs,
      playbackSpeed,
      repeatMode,
      shuffleEnabled,
      isPlayerModalVisible,
      editorTargetItem,
      metadataTargetItem,
      playItem,
      enqueueItem,
      removeFromQueue,
      clearQueue,
      togglePlayPause,
      setIsPlaying,
      setPlaybackProgress,
      seekRequestMs,
      requestSeek,
      clearSeekRequest,
      playNext,
      playPrevious,
      handleTrackEnded,
      cycleRepeatMode,
      toggleShuffle,
      setPlaybackSpeed,
      openPlayerModal,
      closePlayerModal,
      openInEditor,
      openInMetadataEditor,
      syncUpdatedMediaItem,
    }),
    [
      currentItem,
      queue,
      currentIndex,
      isPlaying,
      positionMs,
      durationMs,
      playbackSpeed,
      repeatMode,
      shuffleEnabled,
      isPlayerModalVisible,
      editorTargetItem,
      metadataTargetItem,
      playItem,
      enqueueItem,
      removeFromQueue,
      clearQueue,
      togglePlayPause,
      setPlaybackProgress,
      seekRequestMs,
      requestSeek,
      clearSeekRequest,
      playNext,
      playPrevious,
      handleTrackEnded,
      cycleRepeatMode,
      toggleShuffle,
      openPlayerModal,
      closePlayerModal,
      openInEditor,
      openInMetadataEditor,
      syncUpdatedMediaItem,
    ]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return ctx;
}
