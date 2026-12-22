package com.belalkharoba.mawarazaman;

import android.content.Intent;
import android.webkit.JavascriptInterface;

/**
 * جسر المشاركة بين اللعبة (WebView) وأندرويد.
 * اللعبة بتنادي:
 *   MawarShare.share(text)  -> بيفتح شيت المشاركة بتاع أندرويد (واتساب، تليجرام، رسائل…)
 * الشيت نفسه هو اللي بيعرض التطبيقات المتاحة، ومفيش أي بيانات بتتبعت من غير ما اللاعب يختار.
 */
public class ShareBridge {

    private final MainActivity activity;

    ShareBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void share(final String text) {
        if (text == null || text.trim().isEmpty()) {
            return;
        }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    send.putExtra(Intent.EXTRA_TEXT, text);
                    Intent chooser = Intent.createChooser(send, "شارك");
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(chooser);
                } catch (Exception ignored) {
                    // مفيش تطبيق يقدر يستقبل المشاركة — بنرجع بهدوء.
                }
            }
        });
    }
}
