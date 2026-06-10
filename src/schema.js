// Config field map for the Hitscan 192-byte flash page (see ../../PROTOCOL.md §3.6).
// Each scalar field on flash is stored as [value][0x55-value]; this module reads/writes
// the *value* and lets driver.writeField append the per-field checksum.

export const OFF = {
  polling: 0x00,
  dpiCount: 0x02,
  dpiActive: 0x04,
  lod: 0x0a,
  dpiValue: 0x0c,   // 8 × 4B [Xraw][Yraw][flag][chk]
  dpiColor: 0x2c,   // 8 × 4B [R][G][B][chk]
  buttons: 0x60,    // 16 × 4B [type][code][mod][chk]
  debounce: 0xa9,   // value = ms (0-8)
  motionSync: 0xab,
  angleSnap: 0xaf,
  ripple: 0xb1,
  autoSleep: 0xb5,
  sleepTime: 0xb7,  // unit = 10 seconds
  highPerf: 0xb9,
};

export const DPI_STAGES = 8;
export const DPI_STEP = 50;
export const DPI_MIN = 50;
export const DPI_MAX = 26000; // PAW3395; DPI grade is 16-bit (b0=low, b2=high)

// polling rate: flash[0] raw value per Hz (bitmask). 8K dongle (PID 0x0300) unlocks 2000/4000/8000.
export const POLLING_VAL = { 125: 0x08, 250: 0x04, 500: 0x02, 1000: 0x01, 2000: 0x10, 4000: 0x20, 8000: 0x40 };
const RAW_TO_HZ = Object.fromEntries(Object.entries(POLLING_VAL).map(([hz, raw]) => [raw, +hz]));
export const pollingHz = (raw) => (RAW_TO_HZ[raw] ?? null);
export const pollingRaw = (hz) => (POLLING_VAL[hz] ?? 0x01);
export const PID_8K = 0x0300; // high-polling-rate dongle
export const pollingTiers = (pid) =>
  (pid === PID_8K ? [125, 250, 500, 1000, 2000, 4000, 8000] : [125, 250, 500, 1000]);

export const LOD = { 1: '1mm', 2: '2mm' };

// auto-sleep time encoded in units of 10s
export const SLEEP_OPTIONS = [
  { label: '10 sec', units: 1 },
  { label: '30 sec', units: 3 },
  { label: '1 min', units: 6 },
  { label: '2 min', units: 12 },
  { label: '5 min', units: 30 },
  { label: '10 min', units: 60 },
  { label: '15 min', units: 90 },
];

// DPI grade is 16-bit: grade = low | (high << 8); DPI = (grade + 1) * 50
export const dpiFromRaw = (lo, hi = 0) => ((((hi << 8) | lo) + 1) * DPI_STEP);
export const dpiToGrade = (dpi) => Math.max(0, Math.min(0xffff, Math.round(dpi / DPI_STEP) - 1));

// verify [value][chk] pair; return value or null
const field1 = (b, off) => (b[off + 1] === ((0x55 - b[off]) & 0xff) ? b[off] : null);

export function parseConfig(b) {
  const cfg = {
    pollingRaw: field1(b, OFF.polling),
    pollingHz: pollingHz(field1(b, OFF.polling)),
    dpiCount: field1(b, OFF.dpiCount),
    dpiActive: field1(b, OFF.dpiActive),
    lod: field1(b, OFF.lod),
    motionSync: !!field1(b, OFF.motionSync),
    angleSnap: !!field1(b, OFF.angleSnap),
    ripple: !!field1(b, OFF.ripple),
    highPerf: !!field1(b, OFF.highPerf),
    autoSleep: !!field1(b, OFF.autoSleep),
    sleepUnits: field1(b, OFF.sleepTime),
    debounce: field1(b, OFF.debounce),
    dpis: [],
    buttons: [],
    raw: b,
  };
  for (let s = 0; s < DPI_STAGES; s++) {
    const vo = OFF.dpiValue + s * 4;
    const co = OFF.dpiColor + s * 4;
    const hi = b[vo + 2]; // shared high byte for X/Y
    cfg.dpis.push({
      x: dpiFromRaw(b[vo], hi), y: dpiFromRaw(b[vo + 1], hi),
      xRaw: b[vo], yRaw: b[vo + 1], hi,
      color: [b[co], b[co + 1], b[co + 2]],
    });
  }
  for (let i = 0; i < 16; i++) {
    const o = OFF.buttons + i * 4;
    cfg.buttons.push({ type: b[o], code: b[o + 1], mod: b[o + 2] });
  }
  return cfg;
}

// hex helper for color
export const rgbHex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
export const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
};

// --- write actions (each returns a thunk: (dev) => Promise) -------------
export const setPolling = (hz) => (dev) => dev.writeField(OFF.polling, [pollingRaw(hz)]);
export const setDpiCount = (n) => (dev) => dev.writeField(OFF.dpiCount, [n]);
export const setDpiActive = (i) => (dev) => dev.writeField(OFF.dpiActive, [i]);
export const setLod = (mm) => (dev) => dev.writeField(OFF.lod, [mm]);
export const setToggle = (off, on) => (dev) => dev.writeField(off, [on ? 1 : 0]);
export const setSleepTime = (units) => (dev) => dev.writeField(OFF.sleepTime, [units]);
export const setDebounce = (ms) => (dev) => dev.writeField(OFF.debounce, [ms]);
export const setLongRange = (on) => (dev) => dev.setLongRange(on);
export const setDpiValue = (stage, dpi) => (dev) => {
  const g = dpiToGrade(dpi);              // 16-bit grade
  const lo = g & 0xff, hi = (g >> 8) & 0xff;
  return dev.writeField(OFF.dpiValue + stage * 4, [lo, lo, hi]); // [X_low][Y_low][shared_high]
};
export const setDpiColor = (stage, rgb) => (dev) => dev.writeField(OFF.dpiColor + stage * 4, rgb);

// --- button remap (mouse + utility functions; confirmed) ----------------
// record = [type][code][mod] written at 0x60 + idx*4 (count 4, +chk appended).
// M1..M6 → flash slot. Note M4/M5 swapped vs raw order: UI button 4 = Forward (0x70), 5 = Back (0x6c).
export const BUTTON_OFFSETS = [0x60, 0x64, 0x68, 0x70, 0x6c, 0x74];
export const BUTTON_FUNCS = {
  left: { label: 'Left Click', rec: [0x01, 0x01, 0x00] },
  right: { label: 'Right Click', rec: [0x01, 0x02, 0x00] },
  middle: { label: 'Middle Click', rec: [0x01, 0x04, 0x00] },
  backward: { label: 'Back', rec: [0x01, 0x08, 0x00] },
  forward: { label: 'Forward', rec: [0x01, 0x10, 0x00] },
  dpiCycle: { label: 'DPI Loop', rec: [0x02, 0x01, 0x00] },
  dpiUp: { label: 'DPI +', rec: [0x02, 0x02, 0x00] },
  dpiDown: { label: 'DPI -', rec: [0x02, 0x03, 0x00] },
  polling: { label: 'Polling Switch', rec: [0x07, 0x00, 0x00] },
  disabled: { label: 'Disabled', rec: [0x00, 0x00, 0x00] },
};
export const buttonFuncKey = (b) =>
  Object.keys(BUTTON_FUNCS).find((k) => BUTTON_FUNCS[k].rec.every((v, i) => v === [b.type, b.code, b.mod][i]));
export const setButton = (idx, funcKey) => (dev) => dev.writeField(BUTTON_OFFSETS[idx], BUTTON_FUNCS[funcKey].rec);

// remap menu tree — only functions with a confirmed flash write format
export const REMAP_TREE = [
  { kind: 'item', key: 'left', label: 'Left Click' },
  { kind: 'item', key: 'right', label: 'Right Click' },
  { kind: 'item', key: 'middle', label: 'Middle Click' },
  { kind: 'item', key: 'forward', label: 'Forward' },
  { kind: 'item', key: 'backward', label: 'Back' },
  { kind: 'item', key: 'polling', label: 'Polling Rate Switch' },
  { kind: 'sub', label: 'CPI', items: [
    { key: 'dpiCycle', label: 'DPI Loop' }, { key: 'dpiUp', label: 'DPI +' }, { key: 'dpiDown', label: 'DPI -' },
  ] },
  { kind: 'item', key: 'disabled', label: 'Disabled' },
];

// switch active profile (opcode 0x0f). idx is 0-based.
export const setProfile = (idx) => (dev) => dev.setProfile(idx);

// --- restore / import-export --------------------------------------------
export const restoreFactory = () => (dev) => dev.restoreFactory();

const PAGE = 192;
export const PROFILE_MAGIC = [0x48, 0x53, 0x57, 0x42]; // "HSWB"

// export the raw config page as a .bin (magic + version + 192 bytes)
export function exportProfile(buf) {
  const out = new Uint8Array(5 + PAGE);
  out.set(PROFILE_MAGIC, 0); out[4] = 1; out.set(buf.slice(0, PAGE), 5);
  return out;
}
// a valid config page must have correct per-field checksums on key fields
const validConfigPage = (p) =>
  p.length >= PAGE && [0x00, 0x02, 0x04, 0x0a].every((o) => p[o + 1] === ((0x55 - p[o]) & 0xff));

// ONLY accept files exported by THIS app (HSWB magic) AND that pass checksum validation.
// NEVER accept a foreign .bin (e.g. official Hitscan Utility export) — its header is not a
// config page and writing it corrupts the device. Returns 192-byte page or null.
export function parseProfile(bytes) {
  if (bytes.length < 5 + PAGE) return null;
  if (!PROFILE_MAGIC.every((m, i) => bytes[i] === m)) return null;
  const page = bytes.slice(5, 5 + PAGE);
  return validConfigPage(page) ? page : null;
}
// build the sequence of field writes to restore a raw page (preserves stored values+flags)
export function importThunks(buf) {
  const w = (off, bytes) => (dev) => dev.writeField(off, bytes);
  const t = [OFF.polling, OFF.dpiCount, OFF.dpiActive, OFF.lod, OFF.debounce,
    OFF.motionSync, OFF.angleSnap, OFF.ripple, OFF.autoSleep, OFF.sleepTime, OFF.highPerf]
    .map((off) => w(off, [buf[off]]));
  for (let s = 0; s < DPI_STAGES; s++) {
    const vo = OFF.dpiValue + s * 4; const co = OFF.dpiColor + s * 4;
    t.push(w(vo, [buf[vo], buf[vo + 1], buf[vo + 2]]));
    t.push(w(co, [buf[co], buf[co + 1], buf[co + 2]]));
  }
  for (let i = 0; i < 6; i++) { const o = BUTTON_OFFSETS[i]; t.push(w(o, [buf[o], buf[o + 1], buf[o + 2]])); }
  return t;
}
