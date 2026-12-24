/* ===== اسم اللعبة في مكان واحد — غيّر السطر ده وبس ===== */
window.BRAND = {
  name: "عالم الأطفال",   /* ← الاسم اللي يظهر على الغلاف والهيدر واسم التطبيق */
  short: "عالم الأطفال",
  kid: "بطل",
  apk: "../kids-world-apk/kids-world.apk"
};
(function () {
  var b = window.BRAND || {};
  function apply() {
    try {
      if (b.name) document.title = b.name;
      var t = document.querySelector("h1.title");
      if (t && b.name) t.textContent = b.name;
      var a = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (a && b.name) a.setAttribute("content", b.name);
      var l = document.getElementById("apk-link");
      if (l && b.apk) l.setAttribute("href", b.apk);
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply);
  else apply();
})();
