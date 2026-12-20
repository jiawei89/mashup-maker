"use client";

// MP3 export: lamejs runs in the visitor's tab, chunk by chunk, so the page
// stays responsive and reports progress while a whole song encodes.

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function encodeMp3(
  buffer: AudioBuffer,
  kbps: number,
  onProgress?: (fraction: number) => void,
): Promise<Blob> {
  const mod: any = await import("@breezystack/lamejs");
  const Mp3Encoder = mod.Mp3Encoder ?? mod.default?.Mp3Encoder ?? mod.lamejs?.Mp3Encoder;
  if (!Mp3Encoder) throw new Error("mp3_encoder_unavailable");
  const channels = Math.min(2, buffer.numberOfChannels);
  const encoder = new Mp3Encoder(channels, buffer.sampleRate, kbps);
  const blockSize = 1152;
  const left = buffer.getChannelData(0);
  const right = channels > 1 ? buffer.getChannelData(1) : left;
  const parts: Uint8Array[] = [];
  const leftInt = new Int16Array(blockSize);
  const rightInt = new Int16Array(blockSize);
  const blocks = Math.ceil(buffer.length / blockSize);
  for (let i = 0; i < blocks; i++) {
    const off = i * blockSize;
    const n = Math.min(blockSize, buffer.length - off);
    for (let j = 0; j < n; j++) {
      const l = Math.max(-1, Math.min(1, left[off + j] || 0));
      const r = Math.max(-1, Math.min(1, right[off + j] || 0));
      leftInt[j] = l < 0 ? l * 0x8000 : l * 0x7fff;
      rightInt[j] = r < 0 ? r * 0x8000 : r * 0x7fff;
    }
    const chunk = encoder.encodeBuffer(
      leftInt.subarray(0, n),
      channels > 1 ? rightInt.subarray(0, n) : leftInt.subarray(0, n),
    );
    if (chunk && chunk.length > 0) parts.push(new Uint8Array(chunk));
    if (i % 128 === 0) {
      onProgress?.(i / blocks);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const end = encoder.flush();
  if (end && end.length > 0) parts.push(new Uint8Array(end));
  onProgress?.(1);
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}
