# Phase 19 — استبدال المجسمات بنماذج GLB جاهزة

هذه حزمة رسومية فقط. تُبقي تصميم الواجهة الحالي قبل Phase 16، وتحافظ على سلوك Phase 17 وخط الكشف والتتبع والتحكم.

## ما الذي يتغير؟

- سيارات الطريق: ثلاثة أشكال GLB مختلفة (سيدان، Estate/SUV، وهاتشباك) حتى لا تتكرر هيئة واحدة في كل المسارات.
- الفانات: نموذج Delivery Van مستقل.
- الحافلات: نموذج City Bus مستقل.
- الشاحنات: نموذج Tow Truck مستقل بدل الصندوق الإجرائي.
- المشاة: نموذجان بشريان Rigged مع حركة Walk مضمّنة.
- الدرون: نموذج Quadcopter مستقل، بينما يبقى موضع الدرون وحركته وكاميرته البرمجية كما هي.
- النماذج الإجرائية القديمة تبقى كبديل تلقائي؛ إذا فشل تنزيل أو تحميل GLB، لا تتعطل المحاكاة.

## ما الذي لا يتغير؟

- `index.html` وملفات CSS وتوزيع الواجهة.
- `backend/` وYOLO وOpenVINO وByteTrack وTarget Memory وIBVS.
- مسارات الأجسام وسرعاتها وارتفاع بداية الدرون والكاميرا وإعدادات التحكم.
- لا يوجد تدريب جديد ولا تعديل للأوزان.

## التثبيت على Windows PowerShell 5.1

1. أوقف خادم الواجهة والـBackend.
2. فك ضغط `VisDrone-3D-Phase19-3D-Assets-Patch.zip` في مجلد مثل:
   `C:\Users\<اسمك>\Downloads\Phase19Patch`
3. افتح PowerShell ونفّذ:

```powershell
cd "$env:USERPROFILE\Downloads\Phase19Patch"
Set-ExecutionPolicy -Scope Process Bypass -Force
.\Install_Phase19_3D_Models.ps1
```

يمكن تمرير مسار المشروع يدويًا إذا كان في مكان آخر:

```powershell
.\Install_Phase19_3D_Models.ps1 -ProjectPath "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
```

يقوم المثبّت بما يلي:

- يتحقق من وجود ملفات Phase 17 المطلوبة قبل التغيير.
- ينزّل ملفات GLB المثبتة على إصدارات محددة، وملفات Basis transcoder المحلية.
- يتحقق من ترويسة GLB وحجم كل ملف، ثم يسجل SHA-256 والمصدر في `assets\models\PHASE19_ASSET_MANIFEST.json`.
- ينشئ نسخة احتياطية مؤرخة للملفات التي سيستبدلها.
- يستبدل أربعة ملفات JavaScript فقط، ويضيف ملفات الأصول تحت `assets\models` و`assets\basis`.

**يتطلب التثبيت اتصال إنترنت** لتنزيل نماذج CC0 وملفات Basis. الأصول ليست مضمنة داخل ZIP؛ يجري تنزيلها مباشرة على جهازك أثناء التثبيت. إذا تعذّر تنزيل نموذج، يتوقف المثبّت قبل استبدال ملفات الكود.

## التشغيل

شغّل المشروع بالطريقة المعتادة بعد اكتمال التثبيت:

Backend:

```powershell
cd "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
.\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 0.0.0.0 --port 8000
```

Frontend في نافذة ثانية:

```powershell
cd "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
python -m http.server 8080 --bind 127.0.0.1
```

ثم افتح `http://127.0.0.1:8080/` واضغط `Ctrl+F5`.

## ملاحظات مهمة

- نماذج السيارات والفانات والحافلات والمشاة والدرون هي نماذج عرض فقط؛ لا تغير فيزيائية الحركة أو بيانات التتبع.
- دوران عجلات المركبات يربط بالأجزاء التي تسميها ملفات النموذج `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`. إذا اختلفت أسماء العجلات في نسخة أصل معين فقد تتحرك المركبة بشكل طبيعي لكن لا تدور عجلات النموذج المستورد.
- تشغيل النموذج الحقيقي يتطلب تحميل WebGL للأصول محليًا؛ فحوصات الصياغة لا تغني عن مراجعة المشهد الحي على Intel Iris Xe.
- إذا واجهت مشكلة، أوقف الخادمين واستعد النسخة الاحتياطية التي أنشأها المثبّت داخل `backups\before_phase19_models_<timestamp>`.

