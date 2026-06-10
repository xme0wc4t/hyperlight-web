import { useCallback, useEffect, useRef, useState } from 'react';
import { HitscanDevice } from './driver.js';
import {
  parseConfig, exportProfile as buildProfile, parseProfile, importThunks,
  setLongRange as setLongRangeCmd, restoreFactory as restoreCmd, setProfile as setProfileCmd,
} from './schema.js';

const POLL_MS = 1500;

export function useHitscan() {
  const devRef = useRef(null);
  if (!devRef.current) devRef.current = new HitscanDevice();
  const dev = devRef.current;

  const [connected, setConnected] = useState(false);
  const [name, setName] = useState('');
  const [config, setConfig] = useState(null);
  const [battery, setBattery] = useState(null);
  const [longRange, setLongRange] = useState(false);
  const [busy, setBusy] = useState(false);
  const [liveSync, setLiveSync] = useState(true);
  const [error, setError] = useState('');
  const [log, setLog] = useState([]);
  const [manualColor, setManualColorState] = useState(() => localStorage.getItem('hitscan-color') || 'white');
  const setColor = useCallback((c) => { setManualColorState(c); localStorage.setItem('hitscan-color', c); }, []);
  const [cidMid, setCidMid] = useState(null); // { cid, mid }
  const [profile, setProfileState] = useState(0); // 0-based active profile
  const pausePoll = useRef(false);
  const pid = dev.pid;
  // color auto-detected from MID (2=white, 1=black); fall back to manual for unknown MIDs
  const color = cidMid?.mid === 2 ? 'white' : cidMid?.mid === 1 ? 'black' : manualColor;

  const addLog = useCallback((m, kind = 'info') =>
    setLog((l) => [...l.slice(-200), { m, kind, t: Date.now() }]), []);

  const refresh = useCallback(async () => {
    const buf = await dev.readConfig();
    setConfig(parseConfig(buf));
    return buf;
  }, [dev]);

  // battery + long-range: polled every cycle
  const readExtras = useCallback(async () => {
    try { setBattery(await dev.readBattery()); } catch { /* ignore */ }
    try { setLongRange(await dev.readLongRange()); } catch { /* ignore */ }
  }, [dev]);
  // CID/MID (shell color) doesn't change at runtime — read once on connect
  const readId = useCallback(async () => {
    try { setCidMid(await dev.readCidMid()); } catch { /* ignore */ }
  }, [dev]);

  // reconnect to an already-granted device on load
  useEffect(() => {
    const onConn = () => { setConnected(true); setName(dev.name); };
    const onBat = (e) => setBattery(e.detail);
    const onGone = () => { setConnected(false); setConfig(null); setBattery(null); setCidMid(null); };
    dev.addEventListener('connect', onConn);
    dev.addEventListener('battery', onBat);
    dev.addEventListener('disconnect', onGone);
    dev.reconnect().then((ok) => {
      if (ok) { setConnected(true); setName(dev.name); refresh().catch(() => {}); readExtras(); readId(); }
    }).catch(() => {});
    return () => {
      dev.removeEventListener('connect', onConn);
      dev.removeEventListener('battery', onBat);
      dev.removeEventListener('disconnect', onGone);
    };
  }, [dev, refresh, readExtras, readId]);

  // live polling — mirrors changes made in the official Hitscan Utility (no re-entry)
  useEffect(() => {
    if (!connected || !liveSync) return;
    let stopped = false, running = false;
    const tick = async () => {
      if (stopped || running || pausePoll.current) return;
      running = true;
      try {
        const buf = await dev.readConfig();
        if (!stopped) setConfig(parseConfig(buf));
        if (!stopped) await readExtras();
      } catch { /* transient */ }
      finally { running = false; }
    };
    const id = setInterval(tick, POLL_MS);
    return () => { stopped = true; clearInterval(id); };
  }, [connected, liveSync, dev, readExtras]);

  const connect = useCallback(async () => {
    setError('');
    try {
      const ok = await dev.requestAndConnect();
      if (!ok) { setError('ไม่พบอุปกรณ์'); return; }
      setConnected(true); setName(dev.name);
      addLog(`เชื่อมต่อ ${dev.name} (PID 0x${dev.pid.toString(16)})`, 'ok');
      await refresh(); await readExtras(); await readId();
    } catch (e) { setError(e.message); }
  }, [dev, refresh, readExtras, readId, addLog]);

  // run write thunk(s), then re-read to confirm (pauses polling meanwhile)
  const apply = useCallback(async (thunks, label) => {
    if (!connected) return;
    pausePoll.current = true; setBusy(true); setError('');
    try {
      for (const t of [].concat(thunks)) await t(dev);
      await refresh();
      addLog(`✓ ${label}`, 'ok');
    } catch (e) { setError(e.message); addLog(`✗ ${label}: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [connected, dev, refresh, addLog]);

  const setLong = useCallback(async (on) => {
    if (!connected) return;
    pausePoll.current = true; setBusy(true); setError('');
    try {
      await setLongRangeCmd(on)(dev);
      setLongRange(await dev.readLongRange());
      addLog(`✓ Long Distance = ${on}`, 'ok');
    } catch (e) { setError(e.message); addLog(`✗ Long Distance: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [connected, dev, addLog]);

  const switchProfile = useCallback(async (idx) => {
    if (!connected) return;
    pausePoll.current = true; setBusy(true); setError('');
    try {
      await setProfileCmd(idx)(dev);
      setProfileState(idx);
      await refresh(); await readExtras();
      addLog(`✓ Profile ${idx + 1}`, 'ok');
    } catch (e) { setError(e.message); addLog(`✗ Profile: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [connected, dev, refresh, readExtras, addLog]);

  const restore = useCallback(async () => {
    if (!connected) return;
    pausePoll.current = true; setBusy(true); setError('');
    try {
      await restoreCmd()(dev);
      await refresh(); await readExtras();
      addLog('✓ Restore factory', 'ok');
    } catch (e) { setError(e.message); addLog(`✗ Restore: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [connected, dev, refresh, readExtras, addLog]);

  const exportProfile = useCallback(async () => {
    if (!connected) return;
    pausePoll.current = true; setBusy(true);
    try {
      const buf = await dev.readConfig();
      const blob = new Blob([buildProfile(buf)], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'hitscan-profile.bin'; a.click();
      URL.revokeObjectURL(url);
      addLog('✓ Export profile', 'ok');
    } catch (e) { addLog(`✗ Export: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [connected, dev, addLog]);

  const importProfile = useCallback(async (file) => {
    if (!connected || !file) return;
    pausePoll.current = true; setBusy(true); setError('');
    try {
      const page = parseProfile(new Uint8Array(await file.arrayBuffer()));
      if (!page) throw new Error('ไฟล์ไม่ถูกต้อง — รับเฉพาะ .bin ที่ Export จากเว็บนี้ (ห้ามใช้ไฟล์จากโปรแกรม Hitscan ตัวจริง)');
      for (const t of importThunks(page)) await t(dev);
      await refresh(); await readExtras();
      addLog('✓ Import profile', 'ok');
    } catch (e) { setError(e.message); addLog(`✗ Import: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [connected, dev, refresh, readExtras, addLog]);

  const selfTest = useCallback(async () => {
    pausePoll.current = true; setBusy(true);
    try {
      const r = await dev.selfTest(0x00, 1);
      addLog(r.same
        ? `✓ safe-test ผ่าน (0x${r.before[0].toString(16)})`
        : `✗ safe-test: ${r.before} → ${r.after}`, r.same ? 'ok' : 'err');
    } catch (e) { addLog(`✗ safe-test: ${e.message}`, 'err'); }
    finally { setBusy(false); pausePoll.current = false; }
  }, [dev, addLog]);

  return {
    connected, name, config, battery, longRange, busy, liveSync, setLiveSync, error, log,
    color, setColor, pid, cidMid, statusRaw: battery?.raw, profile, switchProfile,
    connect, apply, setLong, restore, exportProfile, importProfile, refresh, selfTest, dev,
  };
}
