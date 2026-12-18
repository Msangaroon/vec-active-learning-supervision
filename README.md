# ระบบนิเทศติดตามกระบวนการจัดกิจกรรมการเรียนรู้แบบ Active Learning ครูอาชีวศึกษา

ระบบเว็บแอปพลิเคชันสำหรับนิเทศ ติดตาม และประเมินผลกระบวนการจัดกิจกรรมการเรียนรู้แบบ Active Learning ของครูอาชีวศึกษา พัฒนาบน **Cloudflare Workers + Cloudflare D1 (SQLite SQL)** พร้อมระบบจัดการหลังบ้าน (Admin Console)

- **ลิงก์ใช้งานจริง (Cloudflare Workers):** https://vec-active-learning.msangaroon-vec.workers.dev
- **รหัสผ่านผู้ดูแลระบบเริ่มต้น (Admin):** `1234` (สามารถเปลี่ยนได้ในเมนู จัดการหลังบ้าน > ภาคเรียนและตั้งค่าระบบ)
- **คู่มือการใช้งานระบบ:** [docs/USER_MANUAL.md](./docs/USER_MANUAL.md)

## ความสามารถหลักของระบบ

- **ภาพรวมและวิเคราะห์ข้อมูล (Overview & Analytics)**: สรุป KPI การนิเทศ คะแนนเฉลี่ยรวม ระดับคุณภาพ ความครอบคลุมของครู กราฟเปรียบเทียบคะแนน 4 ด้านหลัก แยกตามแผนกวิชา และสถิติเทคนิค Active Learning
- **แบบบันทึกการนิเทศ Active Learning (5 ระดับ)**: ประเมินครบ 4 ด้าน 12 ตัวชี้วัด คำนวณคะแนนรวม/เฉลี่ยและระดับคุณภาพแบบเรียลไทม์ พร้อมบันทึกจุดเด่น ข้อเสนอแนะ และแผนการติดตามผล
- **ทะเบียนผลนิเทศ รายงานราชการ และส่งออก CSV**: ค้นหา กรองตามภาคเรียน/แผนกวิชา/สถานะติดตามผล เปิดดูรายงานฉบับเต็มสำหรับสั่งพิมพ์ (`window.print()`) และส่งออก CSV รองรับภาษาไทย (UTF-8 BOM)
- **ระบบจัดการหลังบ้าน (Admin Console)**: เข้าสู่ระบบด้วยรหัสผ่านเริ่มต้น **`1234`** เพื่อ **เพิ่ม / แก้ไข / ลบ** ข้อมูลทั้งหมดในฐานข้อมูล SQL ได้แก่
  - บันทึกผลการนิเทศติดตามและสถานะการติดตามผล
  - รายชื่อครูผู้รับการนิเทศ
  - รายชื่อผู้นิเทศ / ศึกษานิเทศก์
  - แผนกวิชา / สาขาวิชา และสถานศึกษา
  - ด้านและตัวชี้วัดเกณฑ์การนิเทศ Active Learning
  - ปีการศึกษา / ภาคเรียน ชื่อหน่วยงาน และเปลี่ยนรหัสผ่าน Admin

## โครงสร้างฐานข้อมูล SQL (`migrations/`)

- `migrations/0001_initial.sql`: สร้างตาราง SQL ทั้ง 10 ตาราง (`app_settings`, `academic_terms`, `colleges`, `departments`, `teachers`, `supervisors`, `criteria_domains`, `criteria_items`, `supervisions`, `supervision_scores`) พร้อม Foreign Keys และ Indexes
- `migrations/0002_seed.sql`: ข้อมูลตั้งต้นอาชีวศึกษา เกณฑ์ Active Learning 4 ด้าน 12 ตัวชี้วัด และตัวอย่างบันทึกการนิเทศ

## การรันและทดสอบในเครื่อง (Local Development)

```bash
npm install
npm run db:migrate:local
npm run dev
```

## การ Deploy ขึ้น Cloudflare Workers + D1

```bash
npm run db:migrate:remote
npm run deploy
```
