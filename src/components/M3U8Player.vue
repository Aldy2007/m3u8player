<template>
  <div class="page-wrap">
    <el-card class="control-card" shadow="never">
      <template #header>
        <div class="card-title">m3u8 前端播放器</div>
      </template>

      <div class="control-grid">
        <el-input
          v-model="urlInput"
          placeholder="请输入 m3u8 URL"
          clearable
          size="large"
          class="url-input"
        />

        <div class="button-row">
          <el-button type="primary" size="large" :loading="isLoading" @click="loadAndPlay">
            加载并播放
          </el-button>
          <el-button size="large" :disabled="!canPause" @click="pause">暂停</el-button>
          <el-button size="large" :disabled="!canResume" @click="resume">继续</el-button>
          <el-button size="large" :disabled="!canStop" @click="stopAndReset">停止并重置</el-button>
        </div>

        <div class="switch-grid">
          <el-switch
            v-model="preloadAllFirst"
            active-text="预加载全部后再播"
            inactive-text="正常边播边取"
          />
          <el-switch
            v-model="playbackAggressivePrefetch"
            active-text="播放中后台持续预取"
            inactive-text="关闭后台持续预取"
            @change="handleTogglePlaybackPrefetch"
          />
        </div>

        <div class="number-grid">
          <div class="number-item">
            <span class="field-label">并发数</span>
            <el-input-number v-model="concurrency" :min="2" :max="12" />
          </div>
          <div class="number-item">
            <span class="field-label">失败重试</span>
            <el-input-number v-model="retry" :min="0" :max="2" />
          </div>
          <div class="number-item">
            <span class="field-label">关闭后台预取时中断进行中请求</span>
            <el-switch v-model="abortInflightWhenStopContinuous" />
          </div>
        </div>

        <div class="status-line">当前状态：{{ statusLabel }}</div>
      </div>
    </el-card>

    <el-card v-if="variants.length > 0" class="quality-card" shadow="never">
      <template #header>
        <div class="card-title">清晰度选择（Master Playlist）</div>
      </template>
      <div class="quality-row">
        <el-select v-model="selectedVariantUri" placeholder="请选择清晰度" @change="handleVariantChange">
          <el-option
            v-for="variant in variants"
            :key="variant.id"
            :label="variant.label"
            :value="variant.uri"
          />
        </el-select>
      </div>
    </el-card>

    <el-card class="video-card" shadow="never">
      <template #header>
        <div class="card-title">视频区域</div>
      </template>
      <div class="video-box">
        <video ref="videoRef" controls playsinline preload="metadata"></video>
      </div>
    </el-card>

    <el-card class="task-card" shadow="never">
      <template #header>
        <div class="card-title">任务状态</div>
      </template>
      <div class="task-grid">
        <div>总分片数：{{ stats.total }}</div>
        <div>成功数：{{ stats.success }}</div>
        <div>失败数：{{ stats.failed }}</div>
        <div>进度：{{ stats.progress.toFixed(2) }}%</div>
        <div>当前并发：{{ stats.inflight }}</div>
        <div>队列待处理：{{ stats.queued }}</div>
        <div>当前模式：{{ modeLabel }}</div>
      </div>
      <el-progress :percentage="stats.progress" :stroke-width="14" />
      <el-alert
        v-if="liveNotice"
        type="info"
        :closable="false"
        :title="liveNotice"
        show-icon
        class="mt-12"
      />
      <el-alert
        v-if="prefetchWarning"
        type="warning"
        :closable="false"
        :title="prefetchWarning"
        show-icon
        class="mt-12"
      />
    </el-card>

    <el-alert
      v-if="errorMessage"
      type="error"
      show-icon
      closable
      :title="errorMessage"
      class="error-alert"
      @close="errorMessage = ''"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { PlayerStatus, VariantStream } from '../types/hls';
import { isValidHttpUrl, extractReadableError } from '../utils/url';
import { usePlaylistParser } from '../composables/usePlaylistParser';
import { useHlsPlayer } from '../composables/useHlsPlayer';
import { useTsPrefetcher } from '../composables/useTsPrefetcher';

const urlInput = ref('');
const videoRef = ref<HTMLVideoElement | null>(null);
const status = ref<PlayerStatus>('idle');
const isLoading = ref(false);
const errorMessage = ref('');

const preloadAllFirst = ref(false);
const playbackAggressivePrefetch = ref(true);
const abortInflightWhenStopContinuous = ref(false);
const concurrency = ref(6);
const retry = ref(1);

const variants = ref<VariantStream[]>([]);
const selectedVariantUri = ref('');
const activeMediaUrl = ref('');
const activeSegments = ref<string[]>([]);
const isLiveStream = ref(false);

const parser = usePlaylistParser();
const prefetcher = useTsPrefetcher();

const player = useHlsPlayer({
  videoRef,
  onReady: () => {
    status.value = 'ready';
  },
  onPlaying: () => {
    status.value = 'playing';
    if (playbackAggressivePrefetch.value && activeSegments.value.length > 0) {
      prefetcher.startPlaybackPrefetch(activeSegments.value, 0);
    }
  },
  onPause: () => {
    if (status.value !== 'error') {
      status.value = 'paused';
    }
  },
  onError: (message) => {
    status.value = 'error';
    errorMessage.value = message;
  },
});

const stats = prefetcher.stats;
const prefetchWarning = prefetcher.warning;
const liveNotice = prefetcher.liveNotice;

watch([concurrency, retry, abortInflightWhenStopContinuous], () => {
  prefetcher.configure({
    concurrency: concurrency.value,
    retry: retry.value,
    abortInflightWhenStoppingContinuous: abortInflightWhenStopContinuous.value,
  });
});

const statusLabel = computed(() => {
  const map: Record<PlayerStatus, string> = {
    idle: '未加载',
    parsing: '解析中',
    ready: '可播放',
    playing: '播放中',
    paused: '暂停',
    error: '错误',
  };
  return map[status.value];
});

const modeLabel = computed(() => {
  const map: Record<string, string> = {
    idle: '空闲',
    'preload-all': '预加载全部',
    'playback-prefetch': '播放中持续预取',
    cancelled: '已取消',
    completed: '完成',
  };
  return map[stats.value.mode] ?? stats.value.mode;
});

const canPause = computed(() => status.value === 'playing');
const canResume = computed(() => status.value === 'paused' || status.value === 'ready');
const canStop = computed(() => status.value !== 'idle');

async function parsePlaylistByUrl(targetUrl: string) {
  status.value = 'parsing';
  const parsed = await parser.fetchAndParse(targetUrl);

  if (parsed.type === 'master') {
    variants.value = parsed.variants;
    const defaultVariant = parser.pickHighestBandwidthVariant(parsed.variants);
    selectedVariantUri.value = defaultVariant.uri;
    return await parseMediaPlaylist(selectedVariantUri.value);
  }

  variants.value = [];
  selectedVariantUri.value = '';
  activeMediaUrl.value = targetUrl;
  activeSegments.value = parsed.media.segments;
  isLiveStream.value = parsed.media.isLive;
  return parsed.media;
}

async function parseMediaPlaylist(mediaUrl: string) {
  const parsed = await parser.fetchAndParse(mediaUrl);
  if (parsed.type !== 'media') {
    throw new Error('清晰度地址不是 media playlist，无法播放');
  }
  activeMediaUrl.value = mediaUrl;
  activeSegments.value = parsed.media.segments;
  isLiveStream.value = parsed.media.isLive;
  return parsed.media;
}

async function loadAndPlay() {
  errorMessage.value = '';

  if (!isValidHttpUrl(urlInput.value)) {
    status.value = 'error';
    errorMessage.value = 'URL 不合法，请输入 http/https m3u8 地址';
    return;
  }

  isLoading.value = true;

  try {
    prefetcher.resetForNewPlaylist();
    await parsePlaylistByUrl(urlInput.value.trim());

    if (preloadAllFirst.value) {
      await prefetcher.startPreloadAll(activeSegments.value, { isLive: isLiveStream.value });
    }

    await player.loadSource(activeMediaUrl.value);
    await player.play();
  } catch (error) {
    status.value = 'error';
    const readable = extractReadableError(error);
    if (readable.includes('Failed to fetch')) {
      errorMessage.value = '请求失败，可能是网络异常或目标资源未开启 CORS。';
    } else if (readable.includes('HTTP 403') || readable.includes('HTTP 404')) {
      errorMessage.value = `资源访问失败: ${readable}`;
    } else {
      errorMessage.value = readable;
    }
  } finally {
    isLoading.value = false;
  }
}

function pause() {
  player.pause();
}

async function resume() {
  errorMessage.value = '';
  try {
    await player.play();
  } catch (error) {
    status.value = 'error';
    errorMessage.value = `继续播放失败: ${extractReadableError(error)}`;
  }
}

function stopAndReset() {
  player.stopAndReset();
  prefetcher.cancelAll('cancelled');
  status.value = 'idle';
  activeSegments.value = [];
  activeMediaUrl.value = '';
}

function handleTogglePlaybackPrefetch(value: boolean) {
  if (value) {
    if (status.value === 'playing' && activeSegments.value.length > 0) {
      prefetcher.startPlaybackPrefetch(activeSegments.value, 0);
    }
    return;
  }

  prefetcher.stopContinuous();
}

async function handleVariantChange(uri: string) {
  if (!uri) {
    return;
  }

  errorMessage.value = '';
  isLoading.value = true;

  try {
    prefetcher.resetForNewPlaylist();
    await parseMediaPlaylist(uri);

    if (preloadAllFirst.value) {
      await prefetcher.startPreloadAll(activeSegments.value, { isLive: isLiveStream.value });
    }

    await player.loadSource(uri);
    await player.play();
    ElMessage.success('已切换清晰度并重新播放');
  } catch (error) {
    status.value = 'error';
    errorMessage.value = `切换清晰度失败: ${extractReadableError(error)}`;
  } finally {
    isLoading.value = false;
  }
}

onBeforeUnmount(() => {
  player.destroy();
  prefetcher.destroy();
});
</script>

<style scoped>
.page-wrap {
  max-width: 1180px;
  margin: 0 auto;
  padding: 20px 16px 32px;
  display: grid;
  gap: 16px;
}

.card-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.3px;
}

.control-grid {
  display: grid;
  gap: 14px;
}

.url-input {
  width: 100%;
}

.button-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.switch-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
}

.number-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.number-item {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.field-label {
  color: #4d5562;
  font-size: 14px;
}

.status-line {
  font-size: 14px;
  color: #1f2a37;
  font-weight: 600;
}

.quality-row {
  display: flex;
}

.quality-row :deep(.el-select) {
  width: 300px;
  max-width: 100%;
}

.video-box {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 12px;
  overflow: hidden;
  background: radial-gradient(circle at top left, #0f2a3a, #091018 65%);
}

.video-box video {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.task-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 12px;
  color: #1f2937;
}

.error-alert {
  margin-top: 2px;
}

.mt-12 {
  margin-top: 12px;
}

@media (max-width: 768px) {
  .page-wrap {
    padding: 12px 10px 24px;
  }

  .button-row :deep(.el-button) {
    min-height: 42px;
    padding-left: 14px;
    padding-right: 14px;
  }

  .switch-grid {
    gap: 10px;
  }

  .number-grid {
    display: grid;
    gap: 10px;
  }

  .number-item {
    width: 100%;
    justify-content: space-between;
  }

  .task-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
