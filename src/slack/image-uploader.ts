import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { WebClient } from '@slack/web-api';
import sharp from 'sharp';

const MAX_WIDTH = 800;

export interface UploadImageOptions {
  channel: string;
  filePath: string;
  threadTs?: string;
  text?: string;
}

export async function uploadImage(
  client: WebClient,
  { channel, filePath, threadTs, text }: UploadImageOptions,
): Promise<string | undefined> {
  const original = await readFile(filePath);
  const resized = await sharp(original)
    .resize({ width: MAX_WIDTH, withoutEnlargement: true, fit: 'inside' })
    .toBuffer();

  const base = {
    channel_id: channel,
    file: resized,
    filename: basename(filePath),
    ...(text ? { initial_comment: text } : {}),
  };

  const result = await client.filesUploadV2(threadTs ? { ...base, thread_ts: threadTs } : base);

  const files = result.files?.[0]?.files;
  return files?.[0]?.id;
}
