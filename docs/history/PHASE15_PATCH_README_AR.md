# تركيب Phase 15 — استعادة الهدف

1. أوقف خادم Python والواجهة.
2. انسخ مجلد المشروع الحالي احتياطيًا.
3. فك ضغط `VisDrone-3D-Phase15-Target-Recovery-Patch.zip` داخل جذر المشروع `VisDrone-3D-Phase3`، مع الحفاظ على بنية المجلدات والموافقة على استبدال الملفات المحددة في الحزمة.
4. لا تستبدل مجلد `models` أو `.venv` أو `configs/bytetrack_custom.yaml` أو ملفات العالم والكاميرا.
5. شغّل الخادم والواجهة بالطريقة المعتادة.

## الملفات التي يحدّثها التصحيح
- `backend/server.py`
- `backend/control/target_memory.py` (ملف جديد)
- `backend/control/test_target_memory.py` (اختبارات جديدة)
- `js/inference.js`
- `.gitignore`
- `README_PHASE14_AR.md` و`PHASE15_CHANGELOG.md`

## ما يفعله
- يحفظ اختيار الهدف لمدة 1.5 ثانية بعد آخر مشاهدة حقيقية.
- يحاول إعادة ربطه بمعرّف ByteTrack جديد عند وجود تطابق مكاني/فئوي واضح وغير ملتبس.
- يعرض صندوقًا متقطعًا للموقع المتوقع لأول 0.35 ثانية فقط.
- يوقف IBVS ويصفّر أوامره عند فقدان الكشف؛ ولا يستخدم الصندوق المتوقع للتحكم.
- ينشئ سجل CSV لكل جلسة داخل `diagnostics/`.

## التحقق على Windows PowerShell
من جذر المشروع:

```powershell
.\.venv\Scripts\python.exe -m unittest backend.control.test_target_memory -v
.\.venv\Scripts\python.exe -m backend.control.test_ibvs
.\.venv\Scripts\python.exe -m backend.control.test_class_consensus
```

بعد تجربة المحاكاة افتح أحدث ملف `diagnostics/tracking_*.csv`. سجل CSV يوثق الصناديق التي أعادها `model.track`؛ لا يدّعي أنه تفريغ كامل لمخرجات YOLO قبل ByteTrack.

## حدود الاختبار
تم التحقق من اختبارات منطق الذاكرة واختبارات IBVS والفئات، وتجميع Python وفحص صياغة JavaScript. لم يكن Ultralytics أو نموذج OpenVINO موجودًا في بيئة البناء هذه، لذلك لم يتم تشغيل الخادم على النموذج أو اختبار الصورة الحية هنا. يلزم اختبار ذلك على جهاز Windows.
