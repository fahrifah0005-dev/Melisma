export interface Tags {
  container: string;
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  art?: { mime: string; data: Uint8Array };
  /** plain-language note on what was read */
  status: string;
}

const GENRES = ["Blues","Classic Rock","Country","Dance","Disco","Funk","Grunge","Hip-Hop","Jazz","Metal","New Age","Oldies","Other","Pop","R&B","Rap","Reggae","Rock","Techno","Industrial","Alternative","Ska","Death Metal","Pranks","Soundtrack","Euro-Techno","Ambient","Trip-Hop","Vocal","Jazz+Funk","Fusion","Trance","Classical","Instrumental","Acid","House","Game","Sound Clip","Gospel","Noise","AlternRock","Bass","Soul","Punk","Space","Meditative","Instrumental Pop","Instrumental Rock","Ethnic","Gothic","Darkwave","Techno-Industrial","Electronic","Pop-Folk","Eurodance","Dream","Southern Rock","Comedy","Cult","Gangsta","Top 40","Christian Rap","Pop/Funk","Jungle","Native American","Cabaret","New Wave","Psychadelic","Rave","Showtunes","Trailer","Lo-Fi","Tribal","Acid Punk","Acid Jazz","Polka","Retro","Musical","Rock & Roll","Hard Rock"];

const u8 = (b: ArrayBuffer) => new Uint8Array(b);

function decode(bytes: Uint8Array, enc: number): string {
  try {
    const td = (l: string) => new TextDecoder(l).decode(bytes).replace(/\u0000+$/g, "");
    if (enc === 0) return td("iso-8859-1");
    if (enc === 1) return td(bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-16le").replace(/^\uFEFF/, "");
    if (enc === 2) return td("utf-16be");
    return td("utf-8");
  } catch { return ""; }
}

function syncsafe(b: Uint8Array, o: number) { return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f); }
const be32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const le32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

function unsync(b: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0xff && b[i + 1] === 0x00) i++; }
  return Uint8Array.from(out);
}

function readId3v2(b: Uint8Array): Tags | null {
  if (ascii(b, 0, 3) !== "ID3") return null;
  const ver = b[3];
  const flags = b[5];
  const size = syncsafe(b, 6);
  let body = b.subarray(10, 10 + size);
  if (flags & 0x80 && ver < 4) body = unsync(body);
  const t: Tags = { container: `MP3 (ID3v2.${ver})`, status: "Tags read from the file (ID3v2)." };
  let o = 0;
  const idLen = ver === 2 ? 3 : 4;
  const hdr = ver === 2 ? 6 : 10;
  while (o + hdr <= body.length) {
    const id = ascii(body, o, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let fs = ver === 2 ? (body[o + 3] << 16) | (body[o + 4] << 8) | body[o + 5] : ver === 4 ? syncsafe(body, o + 4) : be32(body, o + 4);
    const fflags = ver === 2 ? 0 : body[o + 9];
    if (fs <= 0 || o + hdr + fs > body.length) break;
    let data = body.subarray(o + hdr, o + hdr + fs);
    if (ver === 4 && fflags & 0x02) data = unsync(data);
    fs = data.length;
    const text = () => decode(data.subarray(1), data[0]).split("\u0000")[0].trim();
    if (id === "TIT2" || id === "TT2") t.title = text();
    else if (id === "TPE1" || id === "TP1") t.artist = text();
    else if (id === "TALB" || id === "TAL") t.album = text();
    else if (id === "TYER" || id === "TYE" || id === "TDRC") t.year = text().slice(0, 4);
    else if (id === "TCON" || id === "TCO") { const g = text(); const m = /^\((\d+)\)/.exec(g) ?? /^(\d+)$/.exec(g); t.genre = m ? GENRES[parseInt(m[1], 10)] ?? g : g; }
    else if ((id === "APIC" || id === "PIC") && !t.art) {
      try {
        const enc = data[0];
        let p = 1;
        let mime = "image/jpeg";
        if (id === "PIC") { mime = ascii(data, p, 3).toLowerCase() === "png" ? "image/png" : "image/jpeg"; p += 3; }
        else { let e = p; while (e < data.length && data[e] !== 0) e++; mime = ascii(data, p, e - p) || "image/jpeg"; p = e + 1; }
        p += 1; // picture type
        if (enc === 1 || enc === 2) { while (p + 1 < data.length && !(data[p] === 0 && data[p + 1] === 0)) p += 2; p += 2; }
        else { while (p < data.length && data[p] !== 0) p++; p += 1; }
        if (p < data.length) t.art = { mime, data: data.slice(p) };
      } catch { /* broken art falls back to placeholder */ }
    }
    o += hdr + fs;
  }
  return t;
}

function readId3v1(b: Uint8Array): Tags | null {
  if (b.length < 128 || ascii(b, b.length - 128, 3) !== "TAG") return null;
  const o = b.length - 128;
  const s = (a: number, n: number) => decode(b.subarray(o + a, o + a + n), 0).trim();
  const g = b[o + 127];
  return { container: "MP3 (ID3v1)", title: s(3, 30), artist: s(33, 30), album: s(63, 30), year: s(93, 4), genre: GENRES[g], status: "Tags read from the file (ID3v1 fallback)." };
}

function readFlac(b: Uint8Array): Tags | null {
  if (ascii(b, 0, 4) !== "fLaC") return null;
  const t: Tags = { container: "FLAC", status: "Tags read from the file (Vorbis comment)." };
  let o = 4;
  while (o + 4 <= b.length) {
    const last = b[o] & 0x80;
    const type = b[o] & 0x7f;
    const len = (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
    const d = b.subarray(o + 4, o + 4 + len);
    if (type === 4) {
      let p = 0;
      const vl = le32(d, p); p += 4 + vl;
      const n = le32(d, p); p += 4;
      for (let i = 0; i < n && p + 4 <= d.length; i++) {
        const l = le32(d, p); p += 4;
        const kv = decode(d.subarray(p, p + l), 3); p += l;
        const eq = kv.indexOf("=");
        if (eq < 0) continue;
        const k = kv.slice(0, eq).toUpperCase(), v = kv.slice(eq + 1);
        if (k === "TITLE") t.title = v; else if (k === "ARTIST") t.artist = v; else if (k === "ALBUM") t.album = v;
        else if (k === "DATE" || k === "YEAR") t.year = v.slice(0, 4); else if (k === "GENRE") t.genre = v;
      }
    } else if (type === 6 && !t.art) {
      try {
        let p = 4;
        const ml = be32(d, p); p += 4;
        const mime = ascii(d, p, ml); p += ml;
        const dl = be32(d, p); p += 4 + dl + 16;
        const pl = be32(d, p); p += 4;
        t.art = { mime, data: d.slice(p, p + pl) };
      } catch { /* placeholder */ }
    }
    o += 4 + len;
    if (last) break;
  }
  return t;
}

function readMp4(b: Uint8Array): Tags | null {
  if (ascii(b, 4, 4) !== "ftyp") return null;
  const t: Tags = { container: "M4A/MP4", status: "Tags read from the file (ilst atoms)." };
  const walk = (s: number, e: number, depth: number) => {
    let o = s;
    while (o + 8 <= e) {
      let size = be32(b, o);
      const type = ascii(b, o + 4, 4);
      if (size === 0) size = e - o;
      if (size < 8 || o + size > e) break;
      if (type === "moov" || type === "udta" || type === "ilst") walk(o + 8, o + size, depth + 1);
      else if (type === "meta") walk(o + 12, o + size, depth + 1);
      else if (depth >= 3 || ["\u00a9nam", "\u00a9ART", "\u00a9alb", "\u00a9day", "\u00a9gen", "gnre", "covr"].includes(type)) {
        const di = o + 8;
        if (ascii(b, di + 4, 4) === "data") {
          const payload = b.subarray(di + 16, o + size);
          if (type === "\u00a9nam") t.title = decode(payload, 3);
          else if (type === "\u00a9ART") t.artist = decode(payload, 3);
          else if (type === "\u00a9alb") t.album = decode(payload, 3);
          else if (type === "\u00a9day") t.year = decode(payload, 3).slice(0, 4);
          else if (type === "\u00a9gen") t.genre = decode(payload, 3);
          else if (type === "gnre" && payload.length >= 2) t.genre = GENRES[((payload[0] << 8) | payload[1]) - 1];
          else if (type === "covr") t.art = { mime: payload[0] === 0x89 ? "image/png" : "image/jpeg", data: payload.slice() };
        }
      }
      o += size;
    }
  };
  walk(0, b.length, 0);
  return t;
}

function readWav(b: Uint8Array): Tags | null {
  if (ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WAVE") return null;
  const t: Tags = { container: "WAV", status: "Tags read from the file (LIST INFO)." };
  let o = 12;
  while (o + 8 <= b.length) {
    const id = ascii(b, o, 4);
    const sz = le32(b, o + 4);
    if (id === "LIST" && ascii(b, o + 8, 4) === "INFO") {
      let p = o + 12;
      const end = Math.min(b.length, o + 8 + sz);
      while (p + 8 <= end) {
        const k = ascii(b, p, 4);
        const l = le32(b, p + 4);
        const v = decode(b.subarray(p + 8, p + 8 + l), 3).trim();
        if (k === "INAM") t.title = v; else if (k === "IART") t.artist = v; else if (k === "IPRD") t.album = v; else if (k === "ICRD") t.year = v.slice(0, 4); else if (k === "IGNR") t.genre = v;
        p += 8 + l + (l % 2);
      }
    }
    o += 8 + sz + (sz % 2);
  }
  return t;
}

/** Never throws. Garbage in gives a structured note out. */
export function readTags(buf: ArrayBuffer): Tags {
  try {
    const b = u8(buf);
    const hit = readId3v2(b) ?? readFlac(b) ?? readMp4(b) ?? readWav(b) ?? readId3v1(b);
    if (hit) {
      if (!hit.title && !hit.artist && !hit.album && !hit.art) hit.status = hit.container + ": container recognised, no usable tags found.";
      return hit;
    }
    if (ascii(b, 0, 4) === "OggS") return { container: "OGG", status: "OGG tags are not read by this build. Title and artist stay manual." };
    if (ascii(b, 0, 4) === "FORM") return { container: "AIFF", status: "AIFF tags are not read by this build." };
    if (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xb2) return { container: "WMA", status: "WMA tags are not read by this build." };
    return { container: "unknown", status: "No readable tags in this container." };
  } catch {
    return { container: "unknown", status: "Tag reader failed on this file. Playback is unaffected." };
  }
}
