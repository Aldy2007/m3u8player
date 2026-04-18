import { onBeforeUnmount, type Ref } from 'vue';
import Hls from 'hls.js';

interface UseHlsPlayerOptions {
  videoRef: Ref<HTMLVideoElement | null>;
  onReady: () => void;
  onPlaying: () => void;
  onPause: () => void;
  onError: (message: string) => void;
}

export function useHlsPlayer(options: UseHlsPlayerOptions) {
  let hls: Hls | null = null;

  const cleanupVideoSource = () => {
    const video = options.videoRef.value;
    if (!video) {
      return;
    }

    video.pause();
    video.removeAttribute('src');
    video.load();
  };

  const destroy = () => {
    if (hls) {
      hls.destroy();
      hls = null;
    }
    cleanupVideoSource();
  };

  async function loadSource(url: string): Promise<void> {
    destroy();

    const video = options.videoRef.value;
    if (!video) {
      throw new Error('未找到视频节点');
    }

    video.onplaying = () => options.onPlaying();
    video.onpause = () => {
      if (!video.ended) {
        options.onPause();
      }
    };

    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });

      hls.attachMedia(video);
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        hls?.loadSource(url);
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        options.onReady();
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        const reason = data.details ? `${data.type}: ${data.details}` : data.type;
        options.onError(`hls.js 错误: ${reason}`);
        if (data.fatal) {
          destroy();
        }
      });
      return;
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url;
      video.onloadedmetadata = () => options.onReady();
      video.onerror = () => {
        options.onError('浏览器原生 HLS 播放失败，可能是 CORS 或资源不可达');
      };
      return;
    }

    throw new Error('当前浏览器不支持 HLS 播放');
  }

  async function play(): Promise<void> {
    const video = options.videoRef.value;
    if (!video) {
      throw new Error('未找到视频节点');
    }
    await video.play();
  }

  function pause() {
    options.videoRef.value?.pause();
  }

  function stopAndReset() {
    destroy();
  }

  onBeforeUnmount(() => {
    destroy();
  });

  return {
    loadSource,
    play,
    pause,
    stopAndReset,
    destroy,
  };
}
