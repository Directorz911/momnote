# MOMNOTE push server

Cloudflare Worker ที่ปลุกแอปให้แจ้งเตือนแม้ปิดอยู่ เก็บเพียงที่อยู่ push ของเครื่องและเวลาที่ต้องปลุก

ตั้งค่า:
1. สร้าง KV namespace แล้วผูกกับ Worker ด้วยชื่อตัวแปร `KV`
2. วางโค้ด `worker.js`
3. เพิ่ม Cron Trigger `* * * * *`
4. ใส่ URL ของ Worker ใน `push-config.js` (`PUSH_URL`)
