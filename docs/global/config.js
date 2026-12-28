/* ============================================================
   KHAROBA CHAT — النواة العالمية
   إعدادات Firebase في مكان واحد. المفتاح ده مفتاح عام،
   مكانه الطبيعي في الكود المنشور.
   ============================================================ */

self.KHAROBA_CONFIG = {
  version: "1.0.14",
  appName: "KHAROBA CHAT",

  /* ستر ثابت بيتخلط مع رقم الموبايل قبل الـhash.
     من غيره، SHA-256 لرقم مصري بيتكسر بالقوة الغاشمة.
     لو اتغير، كل الأرقام المسجلة قبل كده مش هتتلاقى — فمتغيروش بعد الإطلاق. */
  phonePepper: "kh7-gl0b4l-2f9c1a6b8e3d4051",

  /* غرفة العيلة القديمة — للاستيراد فقط، مش بنكتب فيها */
  legacyRoom: "21bd9f22bc95f1d2dd04dd0630a4ead7",

  firebase: {
    apiKey: "AIzaSyCDAguOGhctTLkMMiChSzTydF-tXQlT8og",
    authDomain: "kharoba-chat.firebaseapp.com",
    databaseURL: "https://kharoba-chat-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "kharoba-chat",
    storageBucket: "kharoba-chat.firebasestorage.app",
    messagingSenderId: "193106900557",
    appId: "1:193106900557:web:9e67657a3fdc745c530e04",
    measurementId: "G-27FRC3F3Z0"
  }
};
