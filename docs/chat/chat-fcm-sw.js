/* استقبال الإشعارات والتطبيق مقفول (Firebase Cloud Messaging) */
importScripts('config.js');
var CFG = (self.CHAT_CONFIG && self.CHAT_CONFIG.firebase) || {};

if (CFG.apiKey) {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  firebase.initializeApp(CFG);
  try {
    firebase.messaging().onBackgroundMessage(function (payload) {
      var n = (payload && payload.notification) || {};
      var d = (payload && payload.data) || {};
      self.registration.showNotification(n.title || d.name || 'رسالة جديدة', {
        body: n.body || d.text || '',
        icon: 'chat-icon-192.png',
        tag: 'chat-' + (d.room || '')
      });
    });
  } catch (e) {}
}
