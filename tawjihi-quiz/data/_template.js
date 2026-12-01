/*
  قالب مادة جديدة — انسخ هذا الملف باسم المادة (مثلًا data/islamic.js)
  وبعدين أضف بـ index.html قبل js/app.js:
    <script src="data/islamic.js"></script>

  شكل السؤال:
    q: نص السؤال (حط الكلمة بين §...§ لتظهر مظلّلة، مثل: §ما عدا§)
    o: أربع خيارات بالترتيب أ، ب، ج، د
    c: رقم الإجابة الصحيحة (0 = أ، 1 = ب، 2 = ج، 3 = د)
*/
(function () {
  var LESSON1 = [
    { q: "نص السؤال الأول:", o: ["الخيار أ", "الخيار ب", "الخيار ج", "الخيار د"], c: 0 }
  ];

  window.registerSubject({
    id: "subject-id",            // معرّف بالإنجليزي بدون مسافات
    title: "اسم المادة",
    description: "وصف قصير للمادة",
    icon: "📘",
    lessons: [
      { id: "l1", title: "الدرس الأول", subtitle: "عنوان الدرس", questions: LESSON1 }
    ]
  });
})();
