import type { Settings } from '../types';
import { playChime } from './sound';
import { deleteChimeRecord, loadChimeRecord, saveChimeRecord } from './storage';

/** 自定义提示音上限，避免用户导入整张专辑把 IndexedDB 撑爆。 */
const MAX_BYTES = 8 * 1024 * 1024;

const AUDIO_NAME = /\.(mp3|wav|ogg|oga|m4a|aac|flac|weba|webm|opus)$/i;

let objectUrl: string | null = null;
let fileName = '';
let pending: Promise<void> | null = null;

function adopt(blob: Blob, name: string): void {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(blob);
  fileName = name;
}

function drop(): void {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = null;
  fileName = '';
}

export function customChimeName(): string {
  return fileName;
}

export function hasCustomChime(): boolean {
  return objectUrl !== null;
}

/** 启动时把已保存的自定义提示音载入内存，供计时结束后即时播放。 */
export function initChime(): Promise<void> {
  if (pending) return pending;
  pending = (async () => {
    const record = await loadChimeRecord();
    if (record) adopt(record.blob, record.name);
  })();
  return pending;
}

export interface ChimeImportResult {
  ok: boolean;
  message?: string;
}

export async function importChimeFile(file: File): Promise<ChimeImportResult> {
  if (!file.type.startsWith('audio/') && !AUDIO_NAME.test(file.name)) {
    return { ok: false, message: '这个文件不是音频，请选择 mp3 / wav / m4a 等格式。' };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, message: '音频请控制在 8 MB 以内。' };
  }
  const saved = await saveChimeRecord(file, file.name.slice(0, 80));
  if (!saved) {
    return { ok: false, message: '音频保存失败，浏览器可能禁用了本地存储。' };
  }
  adopt(file, file.name.slice(0, 80));
  return { ok: true };
}

export async function clearChimeFile(): Promise<void> {
  drop();
  await deleteChimeRecord();
}

/** 播放阶段结束提示音：优先自定义音频，没有则回落到内置合成音。 */
export function playEndChime(settings: Pick<Settings, 'volume' | 'chime'>): void {
  const level = Math.min(1, Math.max(0, settings.volume));
  if (level <= 0) return;

  if (settings.chime === 'custom' && objectUrl) {
    try {
      const audio = new Audio(objectUrl);
      audio.volume = level;
      const started = audio.play();
      if (started) {
        void started.catch(() => playChime(level));
        return;
      }
    } catch {
      /* 回落到内置提示音 */
    }
  }
  playChime(level);
}
