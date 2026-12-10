// A small MP4 writer for one H.264 video track, for frames encoded with WebCodecs. Every frame gets an exact time (frame n at n / fps),
// so the video plays at an even pace however long each picture took to draw. The index (moov) is written before the data, so a browser can start playing at once.

const enc = new TextEncoder();
const u32 = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u16 = (n: number) => new Uint8Array([(n >>> 8) & 255, n & 255]);
const zeros = (n: number) => new Uint8Array(n);
const cat = (parts: Uint8Array[]) => { const len = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const box = (type: string, ...parts: Uint8Array[]) => { const body = cat(parts); return cat([u32(body.length + 8), enc.encode(type), body]); };
const full = (type: string, version: number, flags: number, ...parts: Uint8Array[]) => box(type, new Uint8Array([version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255]), ...parts);
const MATRIX = cat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

export class Mp4Writer {
  private samples: { data: Uint8Array; key: boolean }[] = [];
  private avcC: Uint8Array | null = null;
  constructor(private width: number, private height: number, private fps: number) {}

  /** Pass to VideoEncoder's `output`. */
  add = (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => {
    if (meta?.decoderConfig?.description && !this.avcC) {
      const d = meta.decoderConfig.description as ArrayBuffer | ArrayBufferView;
      this.avcC = d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
    }
    const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    this.samples.push({ data, key: chunk.type === "key" });
  };

  get frames() { return this.samples.length; }

  private moov(offset: number) {
    const N = this.samples.length, ts = this.fps * 1000, delta = 1000, durTicks = N * delta, durMs = Math.round((N / this.fps) * 1000);
    const mvhd = full("mvhd", 0, 0, u32(0), u32(0), u32(1000), u32(durMs), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2));
    const tkhd = full("tkhd", 0, 3, u32(0), u32(0), u32(1), u32(0), u32(durMs), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(this.width * 65536), u32(this.height * 65536));
    const mdhd = full("mdhd", 0, 0, u32(0), u32(0), u32(ts), u32(durTicks), u16(0x55c4), u16(0));
    const hdlr = full("hdlr", 0, 0, u32(0), enc.encode("vide"), zeros(12), enc.encode("VideoHandler\0"));
    const vmhd = full("vmhd", 0, 1, u16(0), zeros(6));
    const dinf = box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1)));
    const avc1 = box("avc1", zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(this.width), u16(this.height), u32(0x00480000), u32(0x00480000), u32(0), u16(1), zeros(32), u16(0x0018), u16(0xffff), box("avcC", this.avcC ?? new Uint8Array()));
    const stsd = full("stsd", 0, 0, u32(1), avc1);
    const stts = full("stts", 0, 0, u32(1), u32(N), u32(delta));
    const keys = this.samples.map((s, i) => (s.key ? i + 1 : 0)).filter((k) => k > 0);
    const stss = full("stss", 0, 0, u32(keys.length), ...keys.map(u32));
    const stsc = full("stsc", 0, 0, u32(1), u32(1), u32(N), u32(1));
    const stsz = full("stsz", 0, 0, u32(0), u32(N), ...this.samples.map((s) => u32(s.data.length)));
    const stco = full("stco", 0, 0, u32(1), u32(offset));
    const stbl = box("stbl", stsd, stts, stss, stsc, stsz, stco);
    const minf = box("minf", vmhd, dinf, stbl);
    return box("moov", mvhd, box("trak", tkhd, box("mdia", mdhd, hdlr, minf)));
  }

  /** The finished file. */
  finish(): Blob {
    const ftyp = box("ftyp", enc.encode("isom"), u32(512), enc.encode("isom"), enc.encode("iso2"), enc.encode("avc1"), enc.encode("mp41"));
    const dataLen = this.samples.reduce((a, s) => a + s.data.length, 0);
    const moovLen = this.moov(0).length;
    const moov = this.moov(ftyp.length + moovLen + 8);
    const parts = [ftyp, moov, u32(dataLen + 8), enc.encode("mdat"), ...this.samples.map((s) => s.data)] as unknown as BlobPart[];
    return new Blob(parts, { type: "video/mp4" });
  }
}
