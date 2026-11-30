# تركيب Phase 16 على نسخة Phase 15

> هذه حزمة تحديث للواجهة والمشهد ثلاثي الأبعاد، وليست مشروعًا مستقلًا. ركّبها فوق مجلد المشروع الحالي الذي يحتوي على Phase 15.

## 1) أوقف التشغيل وخذ نسخة احتياطية

أوقف خادم الواجهة والخلفية مؤقتًا (`Ctrl+C` في كل نافذة PowerShell). ثم افتح PowerShell ونفّذ:

```powershell
$Project = "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
$Backup = "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3-Phase15-Backup"
New-Item -ItemType Directory -Force -Path $Backup | Out-Null
Copy-Item "$Project\index.html" $Backup -Force
Copy-Item "$Project\css\style.css" "$Backup\style.css" -Force
Copy-Item "$Project\js\world.js" $Backup -Force
Copy-Item "$Project\js\drone.js" $Backup -Force
Copy-Item "$Project\js\vehicles.js" $Backup -Force
Copy-Item "$Project\js\main.js" $Backup -Force
```

## 2) فك الضغط

فك محتويات `VisDrone-3D-Phase16-Mission-Control-Patch.zip` مباشرة داخل مجلد:

`C:\Users\<اسم المستخدم>\Downloads\VisDrone-3D-Phase3`

وافق على استبدال الملفات الستة عند الطلب. بنية الحزمة تستخدم المسارات النسبية للمشروع (`index.html`, `css`, `js`).

## 3) شغّل المشروع

الخلفية:

```powershell
cd "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
.\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 0.0.0.0 --port 8000
```

الواجهة، في نافذة PowerShell ثانية:

```powershell
cd "$env:USERPROFILE\Downloads\VisDrone-3D-Phase3"
python -m http.server 8080 --bind 127.0.0.1
```

افتح `http://127.0.0.1:8080/` ثم نفّذ تحديثًا قسريًا للصفحة (`Ctrl+F5`).

## 4) ملاحظة الرجوع

للرجوع إلى Phase 15، أعد الملفات الستة من مجلد النسخة الاحتياطية إلى مواقعها الأصلية.

## تنبيه

لا تستبدل `models` أو `.venv` أو `backend` أو `configs`. هذه الحزمة لا تحتوي على أوزان النموذج ولا تغيّر أي إعداد خوارزمي.
