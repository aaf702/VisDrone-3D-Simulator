# تطبيق VisDrone 3D Desktop

## ما الذي يضيفه هذا المجلد؟

هذا المجلد يحتوي واجهة Windows Desktop مستقلة عن واجهة المحاكاة ثلاثية الأبعاد. التطبيق نفسه هو لوحة تحكم محلية لتشغيل الخدمات الموجودة في المشروع وإيقافها ومراقبتها. لا يستبدل Three.js أو YOLO11s أو ByteTrack أو IBVS.

## بناء التطبيق على Windows

المتطلبات على جهاز البناء فقط:
- Windows 10/11 64-bit
- Python 3.11 أو أحدث
- اتصال إنترنت لتنزيل PyInstaller

من PowerShell داخل مجلد المشروع:

```powershell
powershell -ExecutionPolicy Bypass -File .\desktop\build_windows.ps1
```

الناتج:
`desktop\dist\VisDrone3D\VisDrone3D.exe`

المجلد كاملًا مطلوب بجانب EXE لأن PyInstaller يبني نسخة onedir، وليس ملفًا وحيدًا ضخمًا. هذا يقلل مشاكل التحميل ويسرّع بدء واجهة Desktop.

## التثبيت

ينشئ GitHub Actions ملف `VisDrone3D-Setup.exe` باستخدام Inno Setup. يتضمن المثبّت واجهة Desktop وملفات المشروع النصية. أوزان PyTorch الكبيرة ومجسمات GLB تُنزّل في أول تشغيل وتُحفظ محليًا، ولا تُضمّن في ملف Git أو في حزمة تثبيت ضخمة.

## التشغيل

1. شغّل `VisDrone3D-Setup.exe`.
2. افتح اختصار VisDrone 3D Simulator.
3. اضغط Start Simulation.
4. في التشغيل الأول، ينشئ المشغّل بيئة Python 3.11، وينزّل المتطلبات والأوزان والأصول الناقصة ويتحقق من سلامة مجسمات GLB ببصمات SHA-256.
5. بعد جاهزية خادم YOLO وواجهة Three.js، يفتح المتصفح تلقائيًا. ويمكنك استخدام Open Simulator لاحقًا.
6. اضغط Stop Simulation لإيقاف عمليات المحاكي التي بدأها هذا التطبيق.

قد يحتاج التشغيل الأول إلى اتصال بالإنترنت ومساحة إضافية لتنزيل Python ومكتبات PyTorch والأوزان. التشغيل اللاحق يستخدم الملفات التي تم تنزيلها محليًا.

## ملاحظات تقنية

- الإدخال يبقى 512×512، وإعداد ByteTrack الموجود في `configs/bytetrack_custom.yaml` لا يتغير.
- حالة YOLO وByteTrack وIBVS واسم جهاز الاستدلال تُقرأ من `/health` في الخادم الحالي.
- IBVS يظهر Ready عند تحميل النموذج، ويتحوّل إلى Active عند تفعيله من واجهة المحاكي.
- السجلات تحفظ في `.visdrone-runtime`.
- يعمل backend باستخدام Python منفصل عن واجهة Desktop. لذلك فإن EXE هو تطبيق التحكم، وليس تجميعًا ضخمًا لبيئة PyTorch وCUDA داخل ملف واحد.
