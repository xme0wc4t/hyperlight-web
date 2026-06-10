# Hitscan Mouse — HID Protocol (reverse-engineered from HIDUsb.dll)

> ที่มา: decompile `HIDUsb.dll` (x64) ใน Ghidra. ส่วนที่ทำเครื่องหมาย **[confirmed]** อ่านตรงจากโค้ด,
> **[inferred]** เป็นการอนุมานที่ควรยืนยันด้วย USB capture ก่อนใช้เขียนค่าจริง.

## 1. Transport layer [confirmed]

- ชิป/แพลตฟอร์ม: MediaTek (มี `EnterMTKMode`). เป็นแพลตฟอร์มเมาส์ไร้สายที่ใช้ร่วมหลายแบรนด์.
- DLL คุยผ่าน **Windows HID มาตรฐาน**: `SetupDi*` + `HidD_GetHidGuid` (enumerate) → `CreateFileW` (open) →
  `WriteFile` / `ReadFile` กับ device handle. ไม่มี control transfer พิเศษ → **WebHID ทำได้ครบ**.
- เปิด 2 handle แยกกัน: write handle (`CreateFileW` GENERIC_READ|WRITE) และ read handle (overlapped).
- ขนาด report = **17 ไบต์ (0x11)** ทั้งขาออก (`WriteFile`) และขาเข้า (`ReadFile`).
- ไบต์แรกของ buffer = **HID Report ID = `0x08`**.

### [VERIFIED LIVE ผ่าน WebHID, VID 0x3770 PID 0x0200 "Hitscan USB Receiver"]
collection ของ HIDDevice (Chrome รวมไว้ตัวเดียว, route ตาม report id):
| usagePage | usage | reports | หน้าที่ |
|-----------|-------|---------|---------|
| **0xff02** | 0x02 | **output 0x08 + input 0x08** | **ช่อง config (ใช้ตัวนี้)** |
| 0xff03 | 0x00 | input 0x02 | (status/notify) |
| 0xff04 | 0x02 | feature 0x06 | (?) |
| 0xff05 | 0x00 | input 0x10 | (status/notify) |
| 0x0c | 0x01 | input 0x05 | consumer control |
| 0x01 | 0x80 | — | system control |
| 0x01 | 0x02 / 0x06 | — | mouse / keyboard (WebHID บล็อก) |

ยืนยันสด: `sendReport(0x08, [08 00 00 00 0a …chk=3b])` → ตอบ `08 00 00 00 0a 01 54 02 53 00 55 00 55 00 55 92`
(chk OK ทั้งคู่). raw flash เป็น **[value][0x55−value] สลับกันจริง** (01/54, 02/53, 00/55 …) → โมเดล config + checksum ยืนยันครบ.

### รูปแบบ report (17 ไบต์)
```
offset  0    1       2 .. 15          16
       [08] [opcode] [params ......]  [checksum]
        ^RID
```
- `[0]` = Report ID `0x08`
- `[1]` = opcode
- `[2..15]` = พารามิเตอร์ (ขึ้นกับ opcode)
- `[16]` = checksum

### Checksum [confirmed] (`FUN_18000ec10`, คืนค่า `'U' - sum`)
```
checksum = (0x55 - (sum of bytes[0..15])) & 0xFF      # รวม report id 0x08 ด้วย
```
ตรวจสอบขาเข้าด้วยสูตรเดียวกัน (byte[16] ต้องตรง ไม่งั้น drop).

### WebHID mapping
```js
// ถ้า report เป็นแบบมี ID (numbered): payload = 16 ไบต์ (ไม่รวม id)
const data = new Uint8Array(16);
data[0] = opcode;
// ...ใส่ params ที่ data[1..14]...
data[15] = (0x55 - (0x08 + sum(data[0..14]))) & 0xFF;   // checksum รวม 0x08
await device.sendReport(0x08, data);
```
> หมายเหตุ: ต้องเช็คจาก `device.collections[].outputReports[].reportId` ว่า report เป็น numbered (0x08)
> หรือ unnumbered (0) — ถ้า unnumbered ให้ส่ง 17 ไบต์รวม 0x08 ผ่าน `sendReport(0, ...)`.

### Timing [confirmed]
worker หน่วง ~8 clock tick ก่อนแต่ละ `WriteFile`. ใส่ดีเลย์เล็กน้อย (เช่น 2–8 ms) ระหว่างคำสั่ง.

---

## 2. Opcodes

| opcode | ทิศทาง | ความหมาย | ที่มา |
|--------|--------|----------|-------|
| `0x02` | out | Set PC driver status (แจ้งเมาส์ว่ามีซอฟต์แวร์เชื่อม) | [confirmed] `UsbServer_SetPCDriverStatus` |
| `0x03` | in | (DPI/status — special-cased ใน dispatcher) | [inferred] |
| `0x04` | in/out | Read/Notify current DPI | [confirmed] `ReadCurrentDPI` |
| `0x07` | out | **Write flash** (echo-verified) | [inferred] (dispatcher ทำ full-compare กับ opcode 0x07) |
| `0x08` | out | **Read flash** (addr_hi, addr_lo, count≤10) | [confirmed] `UsbServer_ReadFalshData` |
| `0x0a` | in | Async status push (battery / online) — มี bit `0x40` | [confirmed] dispatcher `FUN_180010f70` |
| `0x0f` | out | Set current config / activate profile | [confirmed] `UsbServer_SetCurrentConfig` |

### 2.1 Read flash — opcode 0x08 [confirmed]
```
[08][08][00][addr_hi][addr_lo][count][00..][chk]
```
- อ่านได้สูงสุด **10 ไบต์/คำสั่ง**; อ่านมากกว่านั้น loop เพิ่ม addr ทีละ 10.
- `ReadReportRate`   = ReadFlash(addr=0x0000, count=1)
- `ReadCurrentDPI`   = ReadFlash(addr=0x0004, count=1)
- `ReadAllFlashData` = ReadFlash(addr=0x0000, count=0xC0=192)  → **main config page = 192 ไบต์**
- response: input report บรรจุ payload 10 ไบต์ต่อ packet, นำมาต่อกันใน buffer (รองรับถึง ~6912/8192 ไบต์).

### 2.2 Set single value — opcode 0x02 / 0x0f [confirmed]
```
[08][opcode][00][00][00][01][value][00..][chk]
       ^                    ^len=1  ^ค่า
```
เช่น SetPCDriverStatus(1) = `08 02 00 00 00 01 01 ...`

### 2.3 Write flash — opcode 0x07 [CONFIRMED จาก encoder FUN_1800077f0]
```
[08][07][00][addr_hi][addr_lo][count][data...][chk]
```
- `addr` = byte offset ใน flash (เหมือน read), `count` = จำนวนไบต์ที่เขียน (รวม per-field checksum)
- `data` = ไบต์ของ field **พร้อม per-field checksum** เช่น polling: `[value][0x55−value]` (count=2)
- `chk` = wire checksum = 0x55 − sum(16 ไบต์แรก) เหมือนเดิม
- encoder เขียน **เฉพาะ field ที่ค่าต่างจากเดิม** (diff) ทีละ field; device echo กลับมาให้ตรวจ.
- ตัวอย่าง ตั้ง Polling 500Hz: `08 07 00 00 00 02 02 53 00..00 [chk]`
- **ปลอดภัยในการทดสอบ**: อ่านค่าเดิม → เขียนค่าเดิมกลับ (no-op) → อ่านซ้ำ ต้องเท่าเดิม ก่อนเขียนค่าจริง.

---

## 3. Config layout (main page, 192 ไบต์ที่ flash offset 0)

จาก `MouseConfigParser` + `ProtocolDataParser`. รูปแบบ raw บน flash เก็บแบบ **[value][checksum]** ต่อ field
(checksum = 0x55 − value). struct ที่ parse แล้ว (เช่นไฟล์ `Device_*.bin` ที่แอปเซฟ) **ไม่มี** checksum แทรก.

### 3.1 ฟิลด์เดี่ยว (จาก MouseConfigParser) [confirmed]
| flash off (value/chk) | default | ความหมาย (อนุมานจากค่า default + UI) |
|------|---------|------|
| `0x00`/`0x01` | 1 | config/profile marker |
| `0x02`/`0x03` | 6 | **DPI max stages** (เพดาน, =6) |
| `0x04`/`0x05` | 2 | **DPI stage count ปัจจุบัน** (=2 ตรงกับ UI) ต้อง < max |
| `0x06`/`0x07` | 0 | **active DPI index** |
| `0x08`/`0x09` | 0 | (sensor/aux) |
| `0x0a`/`0x0b` | 0 | (sensor/aux) |
| `0xa9`/`0xaa` | 8 | (default 8) |
| `0xab`/`0xac` | 1 | toggle (bool) |
| `0xad`/`0xae` | 6 | (default 6) |
| `0xaf`/`0xb0` | 0 | toggle (bool) |
| `0xb1`/`0xb2` | 0 | toggle (bool) |
| `0xb3`/`0xb4` | 0 | toggle (bool) — น่าจะ Ripple Control |
| `0xb5`/`0xb6` | 0 | toggle (bool) — น่าจะ Angle Snapping |
| `0xb7`/`0xb8` | 6 | (default 6) |
| `0xb9`/`0xba` | 0 | (default 0) |

> toggle 5 ตัว (0xab,0xaf,0xb1,0xb3,0xb5) แมปกับ Motion Sync / Ripple / Angle Snap / High Perf /
> Long Distance / LOD — ต้องยืนยันลำดับด้วยการกดใน UI จริงแล้ว diff (ดู §5).

### 3.2 DPI color table [confirmed]
loop 8 รอบ, อ่าน flash `0x0c` stride 4 (bank A) และ `0x2c` stride 4 (bank B), record ละ 3 ไบต์ + checksum
ที่ไบต์ที่ 4 → **8 DPI stage × RGB, 2 bank**.

### 3.3 Button map [confirmed]
loop 16 รอบ, flash `0x60` (`puVar5=param_1+0x61`, stride 4) → **16 ปุ่ม**, record ละ 3 ไบต์ + checksum.
ค่าใน .bin: `01 01`, `01 02`, `01 04`, `01 08`, `01 10` = ซ้าย/ขวา/กลาง/back/forward (bitmask), `02 xx` = ฟังก์ชันอื่น.

### 3.4 Shortcut keys [confirmed]
`BufferToShortcutKey`: flash `0x100` stride **0x20** × 16 ช่อง → struct `0x34`/ช่อง.

### 3.5 Macros [confirmed]
`BufferToMacroKey`: flash `0x300` stride **0x180 (384)** × 16 ช่อง → struct `0x250`/ช่อง.

---

## 3.6 CONFIRMED FIELD MAP (ยืนยันด้วย live diff ผ่าน WebHID)

raw flash ทุก field = **`[value][0x55−value]`** (ยกเว้นที่ระบุ). offset เป็น byte ใน config page 192B.

ทุก field write ทีละตัวด้วย opcode 0x07 (addr = offset, count = ขนาด field+chk).

| offset | field | encoding / ค่าที่ยืนยัน |
|--------|-------|----------------------|
| `0x00` | **Polling rate** | bitmask raw: **1000=0x01, 500=0x02, 250=0x04, 125=0x08, 2000=0x10, 4000=0x20, 8000=0x40** [confirmed]. 2000/4000/8000 ใช้ได้เฉพาะ **8K dongle (PID 0x0300)**; 1K dongle = PID 0x0200 |
| `0x02` | **DPI stage count** | 1–4 [confirmed] |
| `0x04` | **active DPI index** | 0-based [confirmed] |
| `0x06`,`0x08` | (0) | ยังไม่ทราบ |
| `0x0a` | **LOD** | **1=1mm, 2=2mm** [confirmed] |
| `0x0c`+s*4 | **DPI value table** ×8 | record 4B `[Xlow][Ylow][high][chk]`. **DPI = ((low \| (high<<8))+1)×50** (16-bit grade, X/Y แชร์ high byte). 800→`0f 0f 00`, 1600→`1f 1f 00`, 26000→grade 519=`07 07 02`. sensor PAW3395 max 26000 (DPIMaxGrade ต่อ sensor ใน Level.ini) |
| `0x2c`+s*4 | **DPI color table** ×8 | record 4B `[R][G][B][chk]` (10 00 00=แดง, 0f ff 0f=เขียว) [confirmed] |
| `0x4c`–`0x5f` | LED/effect params (?) | ยังไม่ map ละเอียด |
| `0x60`+i*4 | **Button map** ×16 | record 4B `[type][code][mod][chk]`. type01=ปุ่มเมาส์ (code bitmask: 01=L,02=R,04=M,08=back,10=fwd), type02/04/07/08=ฟังก์ชันพิเศษ (DPI loop ฯลฯ) [confirmed structure] |
| `0xa0`–`0xa5` | 6-byte field + chk@`0xa6` | `01 ff 00 ff 07 09` (sensor params) |
| `0xab` | **Motion Sync** | 0/1 [confirmed] |
| `0xaf` | **Angle Snapping** | 0/1 [confirmed] |
| `0xb1` | **Ripple Control** | 0/1 [confirmed] |
| `0xb5` | **Auto Sleep on/off** | 0/1 [confirmed] |
| `0xb7` | **Auto Sleep time** | **หน่วย 10 วินาที** (30=5min, 90=15min; 10s=1,30s=3,1m=6,2m=12,10m=60) [confirmed] |
| `0xb9` | **High Performance** | 0/1 [confirmed] |
| `0xa9` | **Debounce Time** | ค่า = ms ตรง ๆ (0–8) [confirmed] |
| `0xad`,`0xb3` | ยังไม่ map | |

### Device info queries (ยืนยันจาก DLL — ตรงกับ GUI)
DLL `GetDeviceData` เขียน query แล้วอ่าน reply 17 ไบต์ (checksum + opcode-echo เหมือน config) — **report format ตรงกับ GUI 100%**.
| query | wire | reply bytes (WebHID data[] = report ไม่รวม id) |
|---|---|---|
| **CID/MID** | opcode `0xf1`, data[5]=`0x83` | **CID = data[5], MID = data[6]** (`ReadCidMid`) |
| online/info | opcode `0x03` | online = data[5] (`GetDeviceOnLineWithUsbAddress`) |
| version | opcode `0x01` (+ random nonce) | version 3 ไบต์ (`GetDeviceInfo`) |
| battery | opcode `0x04` | battery ~ data[5] |

### Device color / 8K / dongle
- **สี = MID** (จาก opcode 0xf1): **MID 2 = ขาว, 1 = ดำ** — ตรงกับ EXE `FUN_140069680` (struct byte +0x19: 1=black,2=white)
  และไฟล์ Device_CID32_**MID02** (ขาว). → web app อ่าน MID แล้วสลับรูปเมาส์อัตโนมัติ.
- **8K mode**: EXE struct byte `+0x1a` == `0x05` → 8KOnline; `+0x20`=online, `+0x21`=USB/wired. dongle 8K = คนละ PID.
- **PID**: EXE อ่าน `USB_PID/Wireless_PID/Wireless2/4/8_PID` จาก **Level.ini** (ไม่ฮาร์ดโค้ด) — dongle 8K = คนละ PID. detect runtime ใช้ทั้ง PID ที่ enumerate + status byte. (ยังต้องเก็บตัวอย่าง raw status เพื่อ map byte ใน HID report ↔ struct offset)
- **Export .bin จริง (compat)**: `[u32 len=12]"Compx"` + `[u32 len=12]"Drive{N}sensor"` + `[u32 len=0x28bc]config`; import ตรวจ "Compx" + sensor + DPIMaxGrade.

**Long Distance Mode → ไม่อยู่ใน config blob** ใช้ **opcode `0x16`** [confirmed จาก `SetLongRangeMode`]:
wire `[08][16][00][00][00][0a][value][..][chk]`, device echo value ที่ byte[6]. อ่านสถานะกลับด้วย `GetLongRangeMode`.
เหลือ: button remap (ตาราง type/code). ฮาร์ดแวร์: OEM = **Compx**, sensor = **PixArt PAW3395** (จาก export file).

### opcode สรุป (ครบ)
`0x07`=write flash, `0x08`=read flash, `0x02`=SetPCDriverStatus, `0x04`=battery/status query,
`0x09`=**Restore factory** (no param), `0x0f`=SetCurrentConfig, `0x16`=Long Range set,
`0x17`=**Long Range get** (reply value ที่ data[5]), `0x0a`=async status push (in),
`0x01`=device version, `0x03`=online/info, `0xf1`(data[5]=0x83)=**CID/MID** (สี).

### Battery — opcode 0x04 [confirmed cmd]
ส่ง `[08][04][00..][chk]` → ตอบ opcode 0x04 (หรือ push 0x0a). ค่าแบตอยู่ที่ `param_1[6]` = WebHID `data[5]`
(bit 0x40/0x80 = charging flag — **ตำแหน่ง byte ยังต้องยืนยันด้วย raw log จากเครื่องจริง**).

### Button remap — record 4B ที่ `0x60 + idx*4`, write opcode 0x07 count=4 [confirmed]
record = `[type][code][mod][chk]`. ปุ่ม M1..M6 → offset 0x60,0x64,0x68,0x6c,0x70,0x74.
| function | type code mod |
|---|---|
| Left / Right / Middle / Back / Fwd | `01 01/02/04/08/10 00` |
| DPI Loop / + / - | `02 01/02/03 00` |
| Polling Switch | `07 00 00` |
| Disabled | `00 00 00` |
keyboard/media key ใช้ shortcut buffer แยกที่ flash `0x100 + keyBlock` (keyBlock = idx*0x20), entry ละ 3B
`[(0x80=down/0x40=?)|mod_nibble][keycode][?]` + count ที่ byte0 + checksum (จาก `BufferToShortcutKey`) — ยังต้อง diff ยืนยัน 1 ครั้ง.

---

## 4. VID/PID

- DLL **ไม่** ฮาร์ดโค้ด VID/PID — EXE ส่งเข้ามาเป็น string `"vid_%ls&pid_%ls"`.
- EXE มี PID หลายตัว: `USB_PID` (มีสาย), `Wireless_PID` (1K dongle), `Wireless2_PID` (2K),
  `Wireless4_PID` (4K), `Wireless8_PID` (8K). **dongle แต่ละตัว = คนละ PID** → ชุด polling rate ต่างกัน.
- อุปกรณ์ที่เสียบอยู่ตอน RE: **VID `0x3770` PID `0x0200`** (composite, มี vendor-defined collection 6 อันใต้ MI_01).
  ยืนยันว่าใช่ตัวไหนได้โดยถอด dongle แล้วดู VID/PID ที่หายไป.
- ค่าตัวเลข PID ของ dongle ทุกตัว: ต้องไปดึงจาก `Hitscan Utility.exe` (ยังไม่ได้โหลดเข้า Ghidra) หรือ
  เสียบทีละตัวแล้วอ่านจาก Device Manager / WebHID.
