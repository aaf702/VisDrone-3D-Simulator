النماذج

- أثناء نشر الموقع، يحوّل GitHub Actions النموذج العام `best.pt` إلى `best.onnx` داخل نسخة الموقع المنشورة.
- نسخة خادم Python المحلية تستخدم `best.pt` أو مجلد `best_openvino_model/` من الجهاز.
- ملفات الأوزان لا تُحفظ في هذا المستودع؛ مصدر `best.pt` هو المستودع العام VisDrone-Object-Detection-Tracking.
- تم ضبط نسخة المتصفح على إدخال 512×512 مع NMS مدمج؛ أسماء الفئات الـ11 محفوظة في `js/browserYolo.js`.

