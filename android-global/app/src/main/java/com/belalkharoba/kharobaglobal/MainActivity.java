package com.belalkharoba.kharobaglobal;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;

/**
 * KHAROBA CHAT — النواة العالمية.
 * بيفتح الموقع كـ Trusted Web Activity جوه كروم نفسه: ملء الشاشة من غير شرطة،
 * وتسجيل الدخول بجوجل شغال لأنه كروم حقيقي مش WebView.
 */
public class MainActivity extends Activity {

    private static final String START_URL = "https://belalkharoba.github.io/mawara-al-zaman/global/";
    private static final String CHROME = "com.android.chrome";

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Uri uri = Uri.parse(START_URL);

        if (isInstalled(CHROME)) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, uri);
                i.setPackage(CHROME);
                Bundle extras = new Bundle();
                extras.putBinder("android.support.customtabs.extra.SESSION", null);
                extras.putBoolean("android.support.customtabs.extra.EXTRAS_TWA", true);
                extras.putBoolean("android.support.customtabs.extra.EXTRAS_NO_PRIVACY_SANDBOX", true);
                i.putExtras(extras);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                finish();
                return;
            } catch (Exception ignored) { }
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) { }
        finish();
    }

    private boolean isInstalled(String pkg) {
        try {
            getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }
}
