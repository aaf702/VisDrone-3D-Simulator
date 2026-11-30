# تركيب Phase 17 — Continuous Tracking & Smooth Recovery

> هذا التصحيح لا يستبدل التصميم أو ملفات CSS/HTML. وهو مبني على ملفات Phase 15 ومرحلة التصميم السابقة لـ Phase 16.

## قبل التركيب
1. أوقف خادم Python والواجهة.
2. خذ نسخة احتياطية من مجلد المشروع.
3. فك ضغط `VisDrone-3D-Phase17-Continuous-Tracking-Patch.zip` داخل جذر `VisDrone-3D-Phase3` مع المحافظة على بنية المجلدات.
4. وافق على استبدال الملفات الموجودة في الحزمة فقط.
5. لا تستبدل مجلد `models` أو `.venv` أو `configs/bytetrack_custom.yaml` أو `index.html` أو `css/style.css`.

## الملفات التي يحدّثها التصحيح
- `backend/server.py`
- `backend/control/target_memory.py`
- `backend/control/ibvs.py`
- `backend/control/test_target_memory.py`
- `backend/control/test_ibvs.py`
- `js/inference.js`
- `js/controls.js`
- `js/main.js`

## الاختبارات بعد التركيب
من PowerShell داخل مجلد المشروع:

```powershell
.\.venv\Scripts\python.exe -m unittest backend.control.test_target_memory -v
.\.venv\Scripts\python.exe -m backend.control.test_ibvs
.\.venv\Scripts\python.exe -m backend.control.test_class_consensus
```

## تشغيل الخادم والواجهة
PowerShell الأول:

```powershell
cd "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
.\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 0.0.0.0 --port 8000
```

PowerShell الثاني:

```powershell
cd "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
python -m http.server 8080 --bind 127.0.0.1
```

افتح `http://127.0.0.1:8080/` ثم اضغط `Ctrl+F5`.

## بعد التجربة
شغّل YOLO + ByteTrack، اختر هدفًا، فعّل IBVS وراقب استمرارية التتبع. بعد التجربة ارفع أحدث `diagnostics/tracking_*.csv`.

أضيفت إلى CSV الجديد الأعمدة:
- `client_capture_interval_ms`: الفاصل بين التقاط الصور في المتصفح.
- `client_draw_ms`: زمن نسخ الصورة إلى Canvas الالتقاط.
- `client_blob_bytes`: حجم صورة JPEG.
- `server_receive_interval_ms`: الفاصل بين وصول الصور إلى الخادم.

هذه القياسات ستوضح هل مصدر البطء من حلقة العرض/الالتقاط في المتصفح أو من وصول البيانات إلى الخادم. زمن YOLO وحده لا يشرح الفاصل الكبير الذي ظهر في السجل السابق.
