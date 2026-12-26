import type { MovieMetadata } from '../../shared/protocol';

// Files <= 250 MB are hashed in full.
// Larger movies use a deterministic composite SHA-256 fingerprint across size + 4 x 16 MB slices
// so the browser never runs out of memory on 4K/full-length MP4 files.
const FULL_HASH_LIMIT_BYTES = 250 * 1024 * 1024;
const SAMPLE_SLICE_BYTES = 16 * 1024 * 1024;

export interface MovieInspectionResult {
  metadata: MovieMetadata;
  objectUrl: string;
  compatibility: 'good' | 'warning' | 'unsupported';
  compatibilityNote: string;
}

function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function checkCodecSupport(file: File): {
  compatibility: 'good' | 'warning' | 'unsupported';
  note: string;
} {
  const probe = document.createElement('video');
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = file.type || (ext === 'mp4' ? 'video/mp4' : ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : '');

  if (ext === 'mkv' || ext === 'avi') {
    return {
      compatibility: 'warning',
      note: `.${ext.toUpperCase()} playback varies across browsers. MP4 (H.264 + AAC) is recommended for smooth sync.`,
    };
  }

  if (mime === 'video/mp4' || ext === 'mp4') {
    const canH264 = probe.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
    if (canH264 === 'probably' || canH264 === 'maybe') {
      return {
        compatibility: 'good',
        note: 'Browser-ready container. Verify picture & audio play properly below.',
      };
    }
  }

  if (mime) {
    const support = probe.canPlayType(mime);
    if (support === 'probably') {
      return {
        compatibility: 'good',
        note: 'Fully supported by your browser.',
      };
    }
    if (support === 'maybe') {
      return {
        compatibility: 'warning',
        note: 'Likely playable, though some encodings (like HEVC/AC-3) may lack video or audio.',
      };
    }
  }

  return {
    compatibility: 'unsupported',
    note: 'Your browser may not support this format. Convert to MP4 (H.264 + AAC) if it fails to play.',
  };
}

function readVideoMetadata(
  objectUrl: string,
  timeoutMs = 15_000,
): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(
        new Error(
          timeoutMs > 15_000
            ? 'Timed out loading video metadata from the stream URL. Check your connection and try again.'
            : 'Could not read video metadata. This file format or codec may not be supported by your browser.',
        ),
      );
    }, timeoutMs);

    const cleanup = () => {
      window.clearTimeout(timeout);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.src = '';
    };

    video.onloadedmetadata = () => {
      const duration = video.duration;
      const width = video.videoWidth;
      const height = video.videoHeight;
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Invalid video duration detected. Please choose a valid movie file.'));
        return;
      }
      resolve({ duration, width, height });
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Your browser could not decode this video file. Try an MP4 encoded with H.264 video and AAC audio.'));
    };

    video.src = objectUrl;
  });
}

async function computeFileFingerprint(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ sha256: string; hashMode: 'full' | 'sampled' }> {
  if (!window.crypto?.subtle) {
    throw new Error('Web Crypto API is unavailable. Please open this app over HTTPS or localhost.');
  }

  onProgress?.(5);

  if (file.size <= FULL_HASH_LIMIT_BYTES) {
    const buffer = await file.arrayBuffer();
    onProgress?.(70);
    const digest = await window.crypto.subtle.digest('SHA-256', buffer);
    onProgress?.(100);
    return { sha256: bufferToHex(digest), hashMode: 'full' };
  }

  // Deterministic sampled SHA-256 for large movies: size + 4 slices
  const offsets = [
    0,
    Math.floor(file.size * 0.25),
    Math.floor(file.size * 0.5),
    Math.max(0, file.size - SAMPLE_SLICE_BYTES),
  ];

  const header = new TextEncoder().encode(`OLC-SAMPLED-V1:${file.size}:`);
  const sliceBuffers: Uint8Array[] = [header];
  let totalLength = header.byteLength;

  for (let i = 0; i < offsets.length; i++) {
    const start = offsets[i];
    const end = Math.min(file.size, start + SAMPLE_SLICE_BYTES);
    const chunk = new Uint8Array(await file.slice(start, end).arrayBuffer());
    sliceBuffers.push(chunk);
    totalLength += chunk.byteLength;
    onProgress?.(15 + Math.round(((i + 1) / offsets.length) * 60));
  }

  const combined = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of sliceBuffers) {
    combined.set(part, cursor);
    cursor += part.byteLength;
  }

  const digest = await window.crypto.subtle.digest('SHA-256', combined.buffer);
  onProgress?.(100);
  return { sha256: bufferToHex(digest), hashMode: 'sampled' };
}

export async function inspectMovieFile(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<MovieInspectionResult> {
  if (file.size === 0) {
    throw new Error('The selected file appears to be empty.');
  }

  const objectUrl = URL.createObjectURL(file);
  const codecCheck = checkCodecSupport(file);

  try {
    const [{ duration, width, height }, { sha256, hashMode }] = await Promise.all([
      readVideoMetadata(objectUrl),
      computeFileFingerprint(file, onProgress),
    ]);

    const warningOverride =
      width === 0 || height === 0
        ? {
            compatibility: 'warning' as const,
            note: 'Audio may play, but no video track was detected (common with HEVC/H.265 on some browsers).',
          }
        : codecCheck;

    return {
      metadata: {
        name: file.name,
        size: file.size,
        duration: Number(duration.toFixed(2)),
        sha256,
        hashMode,
        sourceType: 'local',
        mimeType: file.type || 'video/mp4',
        videoWidth: width || undefined,
        videoHeight: height || undefined,
      },
      objectUrl,
      compatibility: warningOverride.compatibility,
      compatibilityNote: warningOverride.note,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function inspectStreamUrl(rawUrl: string): Promise<MovieInspectionResult> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please paste a valid https:// video URL (for example, your Cloudflare R2 link).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Stream URL must start with https:// or http://.');
  }

  const { duration, width, height } = await readVideoMetadata(trimmed, 60_000);
  const pathPart = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() ?? 'Cloud Movie');
  const fileName = pathPart.length > 0 ? pathPart : 'Cloud Movie';

  // Deterministic URL digest using Web Crypto
  const hashBytes = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(trimmed),
  );
  const sha256 = bufferToHex(hashBytes);

  const hasVideoTrack = width > 0 && height > 0;

  return {
    metadata: {
      name: fileName,
      size: 0,
      duration: Number(duration.toFixed(2)),
      sha256,
      hashMode: 'url',
      sourceType: 'url',
      streamUrl: trimmed,
      mimeType: fileName.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4',
      videoWidth: width || undefined,
      videoHeight: height || undefined,
    },
    objectUrl: trimmed,
    compatibility: hasVideoTrack ? 'good' : 'warning',
    compatibilityNote: hasVideoTrack
      ? 'Cloud stream loaded and ready! Verify picture & audio below.'
      : 'Stream loaded, but no video track was detected (check that the file is H.264/AAC MP4).',
  };
}
