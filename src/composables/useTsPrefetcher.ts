import { computed, reactive } from 'vue';
import type { PrefetchConfig, PrefetchMode, PrefetchStats } from '../types/hls';

const DEFAULT_CONFIG: PrefetchConfig = {
  concurrency: 6,
  retry: 1,
  abortInflightWhenStoppingContinuous: false,
  liveWindowSize: 30,
};

interface SegmentTask {
  url: string;
  attempt: number;
}

interface StartOptions {
  isLive?: boolean;
}

export function useTsPrefetcher() {
  const config = reactive<PrefetchConfig>({ ...DEFAULT_CONFIG });

  const state = reactive({
    total: 0,
    success: 0,
    failed: 0,
    inflight: 0,
    queued: 0,
    mode: 'idle' as PrefetchMode,
    warning: '',
    liveNotice: '',
  });

  const queue: SegmentTask[] = [];
  const requested = new Set<string>();
  const controllers = new Map<string, AbortController>();
  let running = true;
  let resolveWhenIdle: (() => void) | null = null;

  function recalculateProgress(): number {
    if (!state.total) {
      return 0;
    }
    const done = state.success + state.failed;
    return Math.min(100, Number(((done / state.total) * 100).toFixed(2)));
  }

  const stats = computed<PrefetchStats>(() => ({
    total: state.total,
    success: state.success,
    failed: state.failed,
    progress: recalculateProgress(),
    inflight: state.inflight,
    queued: state.queued,
    mode: state.mode,
  }));

  function setMode(mode: PrefetchMode) {
    state.mode = mode;
  }

  function resetCounters() {
    state.total = 0;
    state.success = 0;
    state.failed = 0;
    state.inflight = 0;
    state.queued = 0;
    state.warning = '';
    state.liveNotice = '';
  }

  function cancelAll(mode: PrefetchMode = 'cancelled') {
    running = false;
    for (const controller of controllers.values()) {
      controller.abort();
    }
    controllers.clear();
    queue.length = 0;
    state.queued = 0;
    state.inflight = 0;
    setMode(mode);
    if (resolveWhenIdle) {
      resolveWhenIdle();
      resolveWhenIdle = null;
    }
  }

  function configure(next: Partial<PrefetchConfig>) {
    if (typeof next.concurrency === 'number') {
      config.concurrency = Math.max(2, Math.min(12, Math.floor(next.concurrency)));
    }
    if (typeof next.retry === 'number') {
      config.retry = Math.max(0, Math.min(2, Math.floor(next.retry)));
    }
    if (typeof next.abortInflightWhenStoppingContinuous === 'boolean') {
      config.abortInflightWhenStoppingContinuous = next.abortInflightWhenStoppingContinuous;
    }
    if (typeof next.liveWindowSize === 'number') {
      config.liveWindowSize = Math.max(5, Math.min(100, Math.floor(next.liveWindowSize)));
    }
  }

  function enqueueUnique(urls: string[]) {
    for (const url of urls) {
      if (requested.has(url)) {
        continue;
      }
      requested.add(url);
      queue.push({ url, attempt: 0 });
    }
    state.queued = queue.length;
  }

  async function processTask(task: SegmentTask) {
    const controller = new AbortController();
    controllers.set(task.url, controller);

    try {
      const response = await fetch(task.url, {
        method: 'GET',
        signal: controller.signal,
        cache: 'force-cache',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      // 读取 body 触发浏览器落缓存。
      await response.arrayBuffer();
      state.success += 1;
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }

      if (task.attempt < config.retry) {
        queue.push({ url: task.url, attempt: task.attempt + 1 });
        state.queued = queue.length;
        return;
      }

      state.failed += 1;
      state.warning = `部分分片预取失败，请检查 CORS 或网络波动: ${String(error)}`;
    } finally {
      controllers.delete(task.url);
      state.inflight = Math.max(0, state.inflight - 1);
    }
  }

  function maybeComplete() {
    if (!running) {
      return;
    }

    if (queue.length === 0 && state.inflight === 0) {
      if (state.mode === 'preload-all' || state.mode === 'playback-prefetch') {
        setMode('completed');
      }
      if (resolveWhenIdle) {
        resolveWhenIdle();
        resolveWhenIdle = null;
      }
    }
  }

  function pumpQueue() {
    if (!running) {
      return;
    }

    while (state.inflight < config.concurrency && queue.length > 0) {
      const task = queue.shift();
      if (!task) {
        break;
      }
      state.queued = queue.length;
      state.inflight += 1;
      void processTask(task).finally(() => {
        pumpQueue();
        maybeComplete();
      });
    }
  }

  function waitUntilDone(): Promise<void> {
    if (!running || (queue.length === 0 && state.inflight === 0)) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      resolveWhenIdle = resolve;
    });
  }

  function applySafetyWarning(totalSegments: number) {
    if (totalSegments > 4000) {
      state.warning = `分片数量 ${totalSegments} 较大，可能带来高流量与内存占用风险。`;
    }
  }

  function startPreloadAll(segments: string[], options: StartOptions = {}): Promise<void> {
    cancelAll('cancelled');
    running = true;
    resetCounters();

    const isLive = Boolean(options.isLive);
    let target = segments;

    if (isLive) {
      target = segments.slice(-config.liveWindowSize);
      state.liveNotice = '直播模式下不支持完整预加载，已降级为当前窗口分片积极预取。';
    }

    state.total = target.length;
    setMode('preload-all');
    applySafetyWarning(target.length);
    enqueueUnique(target);
    pumpQueue();

    return waitUntilDone();
  }

  function startPlaybackPrefetch(segments: string[], fromIndex = 0) {
    running = true;
    if (state.mode !== 'preload-all') {
      setMode('playback-prefetch');
    }

    const target = segments.slice(Math.max(0, fromIndex));
    state.total = Math.max(state.total, target.length);
    applySafetyWarning(target.length);
    enqueueUnique(target);
    pumpQueue();
  }

  function stopContinuous() {
    if (state.mode !== 'playback-prefetch') {
      return;
    }

    queue.length = 0;
    state.queued = 0;
    setMode('idle');

    if (config.abortInflightWhenStoppingContinuous) {
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
      state.inflight = 0;
    }
  }

  function resetForNewPlaylist() {
    cancelAll('cancelled');
    running = true;
    resetCounters();
    requested.clear();
    setMode('idle');
  }

  function destroy() {
    cancelAll('cancelled');
    requested.clear();
  }

  return {
    config,
    stats,
    warning: computed(() => state.warning),
    liveNotice: computed(() => state.liveNotice),
    configure,
    startPreloadAll,
    startPlaybackPrefetch,
    stopContinuous,
    resetForNewPlaylist,
    cancelAll,
    destroy,
  };
}
