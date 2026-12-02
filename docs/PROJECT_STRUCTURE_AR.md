# دليل بنية مستودع VisDrone 3D

المشروع المنشور هو موقع ويب ثابت يعمل من المتصفح عبر GitHub Pages. ابدأ بـ `README.md` لطريقة الاستخدام، ثم استخدم هذا الدليل للوصول إلى ملفات كل جزء.

## الملفات والمجلدات الأساسية

| المسار | الوظيفة |
| --- | --- |
| `index.html` | واجهة الموقع ونقطة تشغيل المحاكاة |
| `css/` | تصميم الواجهة والتخطيط المتجاوب |
| `js/main.js` | ربط المشهد والكاميرات والتحكم والاستدلال ودورة العرض |
| `js/world.js` و`js/vehicles.js` | إنشاء المدينة وحركة المركبات والمشاة |
| `js/drone.js` و`js/camera.js` و`js/controls.js` | نموذج الدرون والكاميرات والتحكم اليدوي |
| `js/inference.js` | تدفق الكشف والتتبع في المتصفح وعرض الأهداف والتحكم البصري |
| `js/browserYolo.js` | تنفيذ YOLO عبر ONNX Runtime Web باستخدام WebGPU أو WASM |
| `js/modelAssets.js` | تحميل مجسمات البيئة ثلاثية الأبعاد |
| `assets/models/` | ملفات GLB التسعة وسجل المصدر والترخيص والبصمات |
| `models/` | تعليمات مصدر الأوزان؛ ملف ONNX يُنشأ داخل ناتج النشر |
| `scripts/` | تحضير مجسمات الموقع والتحقق من الملفات والبصمات |
| `.github/workflows/deploy.yml` | بناء الموقع والتحقق منه ثم نشره إلى GitHub Pages |
| `docs/` | أدلة المشروع ومصادر الأصول وسجل المراحل |

## مسار عمل الموقع

1. يحمّل `index.html` ملفات CSS ووحدات JavaScript.
2. ينشئ `js/main.js` المدينة والدرون والكاميرا باستخدام Three.js.
3. يحمّل `js/inference.js` نموذج المتصفح من `js/browserYolo.js` عند طلب تشغيل الكشف.
4. يُنفّذ YOLO على جهاز الزائر باستخدام WebGPU إن توفر، أو WASM كخيار احتياطي.
5. يعالج متعقب المتصفح نتائج الكشف، ويحدّث واجهة الأهداف وIBVS.
6. يبني GitHub Actions نسخة الموقع، ويحوّل أوزان النموذج إلى ONNX، ويضيف مجسمات GLB المثبتة، ثم يتحقق من سلامتها قبل النشر.

## أين أعدّل؟

- الواجهة والألوان والتخطيط: `index.html` و`css/style.css`.
- المشهد والمدينة: `js/world.js` و`js/vehicles.js`.
- الدرون والكاميرا والتحكم: `js/drone.js` و`js/camera.js` و`js/controls.js`.
- كشف المتصفح والتتبع واختيار الهدف وIBVS: `js/inference.js` و`js/browserYolo.js`.
- مجسمات البيئة: `js/modelAssets.js` و`assets/models/`.
- خطوات النشر والتحقق: `.github/workflows/deploy.yml` و`scripts/`.

## مكونات غير مطلوبة للموقع المنشور

- `backend/` و`configs/`: خادم Python الاختياري وتكامل ByteTrack للتطوير المحلي. لا يحتاجهما موقع GitHub Pages؛ نسخة الموقع تستخدم متعقب المتصفح.
- `desktop/` و`installer/` وملفات تشغيل Windows: مصادر قديمة محفوظة للرجوع التاريخي فقط. لا تُبنى ولا تُنزّل ولا تُستخدم في نشر الموقع.

## النشر

يعمل النشر من GitHub Actions عند التحديث إلى فرع `main`. يجب ضبط مصدر GitHub Pages على **GitHub Actions** من إعدادات المستودع.

الرابط: https://aaf702.github.io/VisDrone-3D-Simulator/

يتحقق سكربت `scripts/verify_pages_assets.mjs` من ملفات الواجهة والنموذج ومن مطابقة كل مجسم GLB للحجم وبصمة SHA-256 المسجلة في `assets/models/PHASE19_ASSET_MANIFEST.json`.
