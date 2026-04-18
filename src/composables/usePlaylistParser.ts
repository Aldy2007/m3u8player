import type { MediaPlaylist, ParsedPlaylist, VariantStream } from '../types/hls';
import { resolveUrl } from '../utils/url';

function parseAttributes(attrLine: string): Record<string, string> {
  const result: Record<string, string> = {};
  const regex = /([A-Z0-9-]+)=((\"[^\"]*\")|([^,]*))(,|$)/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(attrLine)) !== null) {
    const key = match[1];
    const raw = match[2] ?? '';
    result[key] = raw.replace(/^\"|\"$/g, '');
  }

  return result;
}

function parseMasterPlaylist(lines: string[], playlistUrl: string): VariantStream[] {
  const variants: VariantStream[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF:')) {
      continue;
    }

    const attrs = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
    const nextLine = lines[i + 1]?.trim();
    if (!nextLine || nextLine.startsWith('#')) {
      continue;
    }

    const bandwidth = Number(attrs.BANDWIDTH ?? 0);
    const resolution = attrs.RESOLUTION;
    const codecs = attrs.CODECS;
    const uri = resolveUrl(playlistUrl, nextLine);
    const label = `${resolution ?? '未知分辨率'} / ${(bandwidth / 1000).toFixed(0)} kbps`;

    variants.push({
      id: `${bandwidth}-${resolution ?? 'nores'}-${i}`,
      bandwidth,
      resolution,
      codecs,
      uri,
      label,
    });
  }

  return variants;
}

function parseMediaPlaylist(lines: string[], playlistUrl: string): MediaPlaylist {
  const segments: string[] = [];
  let targetDuration: number | undefined;
  let mediaSequence: number | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      targetDuration = Number(line.slice('#EXT-X-TARGETDURATION:'.length));
      continue;
    }

    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      mediaSequence = Number(line.slice('#EXT-X-MEDIA-SEQUENCE:'.length));
      continue;
    }

    if (!line.startsWith('#')) {
      segments.push(resolveUrl(playlistUrl, line));
    }
  }

  const isLive = !lines.some((line) => line.trim() === '#EXT-X-ENDLIST');

  return {
    segments,
    isLive,
    targetDuration,
    mediaSequence,
  };
}

export function usePlaylistParser() {
  async function fetchText(url: string): Promise<string> {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`请求 m3u8 失败: HTTP ${response.status}`);
    }
    return response.text();
  }

  async function fetchAndParse(url: string): Promise<ParsedPlaylist> {
    const text = await fetchText(url);
    const lines = text.split(/\r?\n/);

    if (!lines.some((line) => line.includes('#EXTM3U'))) {
      throw new Error('m3u8 格式异常: 缺少 #EXTM3U 头');
    }

    const hasMasterTag = lines.some((line) => line.trim().startsWith('#EXT-X-STREAM-INF:'));
    if (hasMasterTag) {
      const variants = parseMasterPlaylist(lines, url);
      if (!variants.length) {
        throw new Error('master m3u8 中未解析到可用清晰度');
      }
      return { type: 'master', variants };
    }

    const media = parseMediaPlaylist(lines, url);
    if (!media.segments.length) {
      throw new Error('media m3u8 中未找到 ts 分片');
    }

    return { type: 'media', media };
  }

  function pickHighestBandwidthVariant(variants: VariantStream[]): VariantStream {
    return [...variants].sort((a, b) => b.bandwidth - a.bandwidth)[0];
  }

  return {
    fetchAndParse,
    pickHighestBandwidthVariant,
  };
}
