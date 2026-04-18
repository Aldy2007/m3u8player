export type PlayerStatus =
  | 'idle'
  | 'parsing'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'error';

export interface VariantStream {
  id: string;
  bandwidth: number;
  resolution?: string;
  codecs?: string;
  uri: string;
  label: string;
}

export interface MediaPlaylist {
  segments: string[];
  isLive: boolean;
  targetDuration?: number;
  mediaSequence?: number;
}

export type ParsedPlaylist =
  | {
      type: 'master';
      variants: VariantStream[];
    }
  | {
      type: 'media';
      media: MediaPlaylist;
    };

export type PrefetchMode =
  | 'idle'
  | 'preload-all'
  | 'playback-prefetch'
  | 'cancelled'
  | 'completed';

export interface PrefetchStats {
  total: number;
  success: number;
  failed: number;
  progress: number;
  inflight: number;
  queued: number;
  mode: PrefetchMode;
}

export interface PrefetchConfig {
  concurrency: number;
  retry: number;
  abortInflightWhenStoppingContinuous: boolean;
  liveWindowSize: number;
}
