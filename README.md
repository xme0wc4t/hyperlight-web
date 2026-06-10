<div align="center">

<img src="./HitscanWeb.jpg" alt="Hitscan Web Configurator" width="100%" />

# Hitscan Web Configurator

ตั้งค่าเมาส์ **Hitscan** ผ่านเว็บเบราว์เซอร์ด้วย **WebHID** — ไม่ต้องลงไดรเวอร์หรือแอป

[![Built with React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite&logoColor=white)](https://vitejs.dev)
</div>

---

## ภาพรวม

เว็บแอปนี้เป็นการ **reverse-engineer** โปรแกรม `Hitscan Utility` (Qt5 + `HIDUsb.dll`) ขึ้นมาใหม่เป็น Web App
ที่คุยกับเมาส์ผ่าน **WebHID API** โดยตรง — เปิดในเบราว์เซอร์แล้วตั้งค่าได้เลย ไม่ต้องติดตั้งอะไร

โปรโตคอลทั้งหมดถอดมาจากการ decompile DLL/EXE + ตรวจสอบกับเมาส์จริง (รายละเอียดเต็มอยู่ใน [`./PROTOCOL.md`](./PROTOCOL.md))

## ฟีเจอร์

| หมวด | รองรับ |
|------|--------|
| **DPI** | ปรับค่า (50–26000, ลากหรือพิมพ์), จำนวน stage 1–4, สีต่อ stage, เลือก stage ที่ใช้งาน |
| **Polling Rate** | 125 / 250 / 500 / 1000 Hz · **8K dongle (PID 0x0300)** ปลดล็อกถึง 2000 / 4000 / 8000 Hz |
| **Key Remap** | ปุ่ม 1–6 → Mouse (L/R/M/Forward/Back), CPI (DPI Loop / + / −), Polling Switch, Disabled |
| **Sensor** | LOD (1/2 mm), Ripple Control, Angle Snapping, High Performance, Long Distance Mode |
| **อื่น ๆ** | Motion Sync, Debounce (0–8 ms), Auto Sleep (+เวลา), Battery %, Restore factory |
| **Profile** | สลับ Profile 1–4, Import / Export (.bin) |
| **Realtime** | อ่านค่าจากเมาส์อัตโนมัติ (mirror กับ Hitscan Utility) · auto-detect สีตัวถัง (ขาว/ดำ) จาก MID |

## ความต้องการของระบบ

- **เบราว์เซอร์:** Chrome / Edge / Opera (Firefox, Safari **ไม่รองรับ** WebHID)
- **บริบทที่ปลอดภัย:** ต้องเปิดผ่าน `http://localhost` หรือ `https://` เท่านั้น
- เมาส์ Hitscan + dongle (VID `0x3770`)

## เริ่มใช้งาน

```bash
npm install
npm run dev        # เปิด http://127.0.0.1:5173
```

จากนั้นกด **Connect** แล้วเลือกอุปกรณ์ Hitscan — ถ้าไม่พบอุปกรณ์จะอยู่ที่หน้า Connect,
ถ้าถอด dongle ระหว่างใช้งานจะเด้งกลับหน้า Connect อัตโนมัติ

```bash
npm run build      # build ไป dist/
npm run preview    # ดู production build
```

## โครงสร้างโปรเจกต์

```
hitscan-web/
├── src/
│   ├── driver.js          # WebHID transport — open/read/write flash, checksum, queries
│   ├── schema.js          # field map ของ config page (192B) + encode/decode + write actions
│   ├── useHitscan.js      # React hook — state, live polling, connect/disconnect
│   ├── ui.jsx             # primitives (Panel / Combo / Switch / Radio)
│   ├── App.jsx            # หน้า Connect + 3 แท็บ
│   └── components/        # MainTab · KeyConfigTab · PerformanceTab · MouseView · RemapMenu
├── public/
│   ├── assets/            # รูปเมาส์ (ขาว/ดำ)
│   └── fonts/             # LINE Seed Sans TH
└── ...
```

สถาปัตยกรรม: `driver.js` (คุย HID, ไม่ผูกกับ React) → `schema.js` (แปลง byte ↔ ค่า) → `useHitscan.js` (state) → UI

## โปรโตคอลโดยย่อ

- HID **Report ID `0x08`**, ขนาด **17 ไบต์**, รูปแบบ `[08][opcode][params...][checksum]`
- **checksum** = `(0x55 − ผลรวม 16 ไบต์แรก) & 0xFF`
- opcode: `0x08` อ่าน flash · `0x07` เขียน flash · `0x04` battery · `0x09` restore · `0x16/0x17` long range · `0x0f` profile · `0xf1` CID/MID
- ดูสเปกเต็มที่ [`PROTOCOL.md`](./PROTOCOL.md)

---

## ⚠️ คำเตือน — สิ่งที่ห้ามทำ

> โปรเจกต์นี้เป็นงาน reverse engineering แบบ **ไม่เป็นทางการ** ใช้งานด้วยความเสี่ยงของคุณเอง

- 🚫 **ห้ามทำ Firmware Update / Dongle Pairing ผ่านเว็บนี้**
  ฟังก์ชัน `UsbUpgrade_*` และ `EnterDonglePair*` ถูก**ตัดออกโดยตั้งใจ** — ถ้าทำพลาดเมาส์อาจ **brick (พังถาวร)**
  ถ้าต้องอัปเดตเฟิร์มแวร์/จับคู่ dongle ให้ใช้ **โปรแกรม Hitscan Utility ตัวจริงเท่านั้น**

- 🚫 **ห้ามเขียนค่าลง flash offset ที่ยังไม่ได้ map**
  ไบต์ที่ยังไม่ทราบความหมาย (เช่น `0x06`, `0x08`, `0xad`, `0xb3`) อย่าไปเขียนทับ — อาจทำให้ config เสีย

- ⚠️ **อย่าใช้ระหว่างเมาส์แบต่ำหรือกำลังจะหลับ** — การเขียน flash ขณะไฟไม่นิ่งเสี่ยงเขียนพลาด

- ℹ️ **Import profile**: ไฟล์ `.bin` เป็นฟอร์แมตของเว็บนี้เอง (magic `HSWB`) **ไม่ใช่** ฟอร์แมตเดียวกับ Hitscan Utility

## License

MIT — ดู [`LICENSE`](./LICENSE)
