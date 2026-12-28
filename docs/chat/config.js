/* ============================================================
   الإعدادات كلها هنا — مفيش داعي نلمس أي ملف تاني.
   مفاتيح Firebase متلزقة تحت. لو احتجنا مفتاح الإشعارات بعدين،
   بيتحط في السطر اللي اسمه vapidKey.
   ============================================================ */

self.CHAT_CONFIG = {

  /* اسم التطبيق اللي بيظهر فوق */
  appName: "Kharoba",

  /* رقم الغرفة: ده اللي بيمنع أي حد غريب يدخل.
     طويل وعشوائي عن قصد — اللي معاه اللينك بس هو اللي يقدر يدخل. */
  roomId: "21bd9f22bc95f1d2dd04dd0630a4ead7",

  /* إعدادات Firebase — الزق القيم اللي هتظهرلك في Firebase Console */
  firebase: {
    apiKey: "AIzaSyCDAguOGhctTLkMMiChSzTydF-tXQlT8og",
    authDomain: "kharoba-chat.firebaseapp.com",
    databaseURL: "https://kharoba-chat-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "kharoba-chat",
    storageBucket: "kharoba-chat.firebasestorage.app",
    messagingSenderId: "193106900557",
    appId: "1:193106900557:web:9e67657a3fdc745c530e04",
    vapidKey: ""        /* مفتاح الإشعارات — بنجيبه في خطوة زيادة بعدين */
  }
};
