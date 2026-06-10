// Hitscan mouse WebHID driver — framework-agnostic.
// Protocol (reverse-engineered, see ../../PROTOCOL.md):
//   HID Report ID 0x08, 17-byte reports. Wire = [08][opcode][..][chk(16)].
//   chk = (0x55 - sum(first 16 bytes incl report id)) & 0xff
//   opcode 0x08 = read flash, 0x07 = write flash; addr = byte offset; count <= 10.

export const VENDOR_ID = 0x3770;
export const REPORT_ID = 0x08;
const OP_READ = 0x08;
const OP_WRITE = 0x07;
export const CONFIG_PAGE = 192; // 0xC0
const RESP_TIMEOUT = 700; // fail fast + retry beats one long hang

const sum = (arr, from = 0, to = arr.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += arr[i];
  return s;
};

// per-field checksum (interleaved in flash): 0x55 - sum(value bytes)
export const fieldChk = (valueBytes) => (0x55 - sum(valueBytes)) & 0xff;

// Parse a battery/status report (opcode 0x04 reply or 0x0a push).
// NOTE: byte position is a best guess (param_1[6] = data[5]); confirm with raw log.
export function parseBattery(data) {
  const b = data[5];
  return {
    percent: Math.min(100, b & 0x7f),
    charging: !!(b & 0x80),
    raw: [...data].slice(0, 10),
  };
}

export class HitscanDevice extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.txReportId = REPORT_ID;
    this.numbered = true;
    this._pending = null;     // {addr, resolve, reject, timer}
    this._lock = Promise.resolve(); // serialize requests
    this._onInput = this._onInput.bind(this);
    this._onUnplug = this._onUnplug.bind(this);
    if ('hid' in navigator) navigator.hid.addEventListener('disconnect', this._onUnplug);
  }

  // device physically unplugged → notify so UI bounces back to Connect
  _onUnplug(e) {
    if (e.device?.vendorId === VENDOR_ID) {
      this.device = null;
      this._pending = null;
      this.dispatchEvent(new Event('disconnect'));
    }
  }

  get connected() { return !!this.device?.opened; }
  get name() { return this.device?.productName ?? ''; }
  get pid() { return this.device?.productId ?? 0; }

  // --- connection -------------------------------------------------------
  async requestAndConnect() {
    if (!('hid' in navigator)) throw new Error('เบราว์เซอร์นี้ไม่รองรับ WebHID (ใช้ Chrome/Edge)');
    await navigator.hid.requestDevice({ filters: [{ vendorId: VENDOR_ID }] });
    return this.reconnect();
  }

  // reconnect to an already-permitted device (no user gesture needed)
  async reconnect() {
    const all = (await navigator.hid.getDevices()).filter((d) => d.vendorId === VENDOR_ID);
    if (!all.length) return false;
    // pick the device exposing the config channel (vendor page with output report)
    const pick = all.find((d) => d.collections.some(
      (c) => c.usagePage >= 0xff00 && (c.outputReports || []).length,
    )) || all[0];
    const vc = pick.collections.find((c) => c.usagePage >= 0xff00 && (c.outputReports || []).length)
      || pick.collections.find((c) => c.usagePage >= 0xff00) || pick.collections[0];
    const outR = (vc.outputReports || [])[0];
    if (outR) { this.txReportId = outR.reportId; this.numbered = outR.reportId !== 0; }
    this.device = pick;
    if (!pick.opened) await pick.open();
    pick.removeEventListener('inputreport', this._onInput);
    pick.addEventListener('inputreport', this._onInput);
    this.dispatchEvent(new Event('connect'));
    return true;
  }

  async disconnect() {
    if (this.device?.opened) await this.device.close();
    this.device = null;
  }

  // --- low-level transport ---------------------------------------------
  _wireChk(data16) {
    // data16 excludes report id when numbered; firmware sums incl report id
    const base = this.numbered ? this.txReportId : 0;
    return (0x55 - (base + sum(data16, 0, 15))) & 0xff;
  }

  async _send(data16) {
    data16[15] = this._wireChk(data16);
    if (this.numbered) {
      await this.device.sendReport(this.txReportId, data16);
    } else {
      const full = new Uint8Array(17);
      full[0] = REPORT_ID; full.set(data16, 1);
      full[16] = (0x55 - sum(full, 0, 16)) & 0xff;
      await this.device.sendReport(0, full);
    }
  }

  _onInput(e) {
    const data = new Uint8Array(e.data.buffer);
    // checksum over report id + first 15 bytes
    const ok = ((0x55 - (e.reportId + sum(data, 0, data.length - 1))) & 0xff) === data[data.length - 1];
    const p = this._pending;
    if (p && p.match(data)) {
      this._pending = null;
      clearTimeout(p.timer);
      p.resolve({ data, ok });
      return;
    }
    // unsolicited status push (battery 0x0a etc.)
    if (data[0] === 0x0a) {
      this.dispatchEvent(new CustomEvent('battery', { detail: parseBattery(data) }));
    }
    this.dispatchEvent(new CustomEvent('push', { detail: { reportId: e.reportId, data, ok } }));
  }

  // serialize so concurrent reads/writes never interleave
  _run(fn) {
    const next = this._lock.then(fn, fn);
    this._lock = next.catch(() => {});
    return next;
  }

  // read `count` (<=10) bytes from flash `addr` -> Uint8Array(count)
  readChunk(addr, count) {
    return this._run(() => new Promise((resolve, reject) => {
      const p = new Uint8Array(16);
      p[0] = OP_READ; p[2] = (addr >> 8) & 0xff; p[3] = addr & 0xff; p[4] = count;
      const timer = setTimeout(() => { this._pending = null; reject(new Error(`timeout @0x${addr.toString(16)}`)); }, RESP_TIMEOUT);
      this._pending = {
        match: (d) => d[0] === OP_READ && (((d[2] << 8) | d[3]) === addr),
        resolve: ({ data }) => resolve(data.slice(5, 5 + count)), reject, timer,
      };
      this._send(p).catch((err) => { clearTimeout(timer); this._pending = null; reject(err); });
    }));
  }

  // battery: opcode 0x04 query; reply (0x04) or async status (0x0a) carries the level
  readBattery() {
    return this._run(() => new Promise((resolve, reject) => {
      const p = new Uint8Array(16);
      p[0] = 0x04;
      const timer = setTimeout(() => { this._pending = null; reject(new Error('battery timeout')); }, RESP_TIMEOUT);
      this._pending = {
        match: (d) => d[0] === 0x04 || d[0] === 0x0a,
        resolve: ({ data }) => resolve(parseBattery(data)), reject, timer,
      };
      this._send(p).catch((err) => { clearTimeout(timer); this._pending = null; reject(err); });
    }));
  }

  // read a chunk with retries (device occasionally drops a reply)
  async readChunkRetry(addr, count, tries = 4) {
    let last;
    for (let i = 0; i < tries; i++) {
      try { return await this.readChunk(addr, count); }
      catch (e) { last = e; }
    }
    throw last;
  }

  // read the whole 192-byte config page (robust)
  async readConfig() {
    const buf = new Uint8Array(CONFIG_PAGE);
    for (let addr = 0; addr < CONFIG_PAGE; addr += 10) {
      const count = Math.min(10, CONFIG_PAGE - addr);
      buf.set(await this.readChunkRetry(addr, count), addr);
    }
    return buf;
  }

  // switch active profile — opcode 0x0f (SetCurrentConfig)
  setProfile(idx) {
    return this._run(() => {
      const p = new Uint8Array(16);
      p[0] = 0x0f; p[4] = 0x01; p[5] = idx;
      return this._send(p).then(() => new Promise((r) => setTimeout(r, 30)));
    });
  }

  // write raw field bytes (value bytes WITHOUT per-field checksum) at flash addr.
  // appends per-field checksum like the firmware does. count = bytes+1 (<=10).
  writeField(addr, valueBytes) {
    const data = [...valueBytes, fieldChk(valueBytes)];
    if (data.length > 10) throw new Error('field too large for one write');
    return this._run(() => new Promise((resolve, reject) => {
      const p = new Uint8Array(16);
      p[0] = OP_WRITE; p[2] = (addr >> 8) & 0xff; p[3] = addr & 0xff; p[4] = data.length;
      for (let i = 0; i < data.length; i++) p[5 + i] = data[i];
      this._send(p).then(() => setTimeout(resolve, 12)).catch(reject); // small inter-cmd delay
    }));
  }

  // Long Distance / Long Range mode — opcode 0x16, NOT stored in the config page.
  // wire: [08][16][00][00][00][0a][value][..][chk]  (device echoes value at byte 6)
  setLongRange(on) {
    return this._run(() => {
      const p = new Uint8Array(16);
      p[0] = 0x16; p[4] = 0x0a; p[5] = on ? 1 : 0;
      return this._send(p).then(() => new Promise((r) => setTimeout(r, 12)));
    });
  }

  // read CID/MID — opcode 0xf1 (sub 0x83 at byte 6). response: CID=data[5], MID=data[6].
  // MID encodes shell color: 2 = white, 1 = black (matches EXE image picker).
  readCidMid() {
    return this._run(() => new Promise((resolve, reject) => {
      const p = new Uint8Array(16);
      p[0] = 0xf1; p[5] = 0x83;
      const timer = setTimeout(() => { this._pending = null; reject(new Error('cid/mid timeout')); }, RESP_TIMEOUT);
      this._pending = {
        match: (d) => d[0] === 0xf1,
        resolve: ({ data }) => resolve({ cid: data[5], mid: data[6], raw: [...data].slice(0, 10) }),
        reject, timer,
      };
      this._send(p).catch((err) => { clearTimeout(timer); this._pending = null; reject(err); });
    }));
  }

  // read Long Range state — opcode 0x17 query, value echoed at byte 6 (data[5])
  readLongRange() {
    return this._run(() => new Promise((resolve, reject) => {
      const p = new Uint8Array(16);
      p[0] = 0x17;
      const timer = setTimeout(() => { this._pending = null; reject(new Error('longrange timeout')); }, RESP_TIMEOUT);
      this._pending = { match: (d) => d[0] === 0x17, resolve: ({ data }) => resolve(!!data[5]), reject, timer };
      this._send(p).catch((err) => { clearTimeout(timer); this._pending = null; reject(err); });
    }));
  }

  // restore factory defaults — opcode 0x09
  restoreFactory() {
    return this._run(() => {
      const p = new Uint8Array(16);
      p[0] = 0x09;
      return this._send(p).then(() => new Promise((r) => setTimeout(r, 300)));
    });
  }

  // SAFE self-test: read a field, write the same bytes back (no-op), read again, compare.
  async selfTest(addr, len) {
    const before = (await this.readChunk(addr, len + 1)).slice(0, len);
    await this.writeField(addr, [...before]);
    const after = (await this.readChunk(addr, len + 1)).slice(0, len);
    const same = before.every((b, i) => b === after[i]);
    return { same, before: [...before], after: [...after] };
  }
}
