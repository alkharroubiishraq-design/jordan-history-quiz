/*
  سجلّ المواد.
  كل مادة موجودة بملف خاص فيها داخل مجلد data، وبتسجّل حالها عن طريق registerSubject.
  لإضافة مادة جديدة: انسخ الملف data/_template.js، عبّي الأسئلة، وأضف سطر <script> له في index.html.
*/
window.SUBJECTS = [];
window.registerSubject = function (subject) {
  subject.lessons.forEach(function (L) {
    L.questions.forEach(function (q) { if (!q.lesson) q.lesson = L.title; });
  });
  window.SUBJECTS.push(subject);
};

/* مواد قادمة: بتظهر بالصفحة الرئيسية بعلامة "قريبًا" لحد ما تنضاف أسئلتها */
window.UPCOMING_SUBJECTS = [
  { title: "التربية الإسلامية", icon: "📖" },
  { title: "اللغة العربية", icon: "✍️" },
  { title: "اللغة الإنجليزية", icon: "🔤" }
];
