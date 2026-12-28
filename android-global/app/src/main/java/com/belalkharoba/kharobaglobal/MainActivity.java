package com.belalkharoba.kharobaglobal;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;

import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsServiceConnection;

/**
 * KHAROBA CHAT — النواة العالمية.
 * بيفتح الموقع جوه كروم نفسه (Chrome Custom Tabs) مش WebView،
 * عشان تسجيل الدخول بجوجل يشتغل زي المتصفح بالظبط.
 */
public class MainActivity extends Activity {

    private static final String START_URL = "https://belalkharoba.github.io/mawara-al-zaman/global/";
    private static final int TOOLBAR = Color.parseColor("#0b141a");

    private CustomTabsServiceConnection connection;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        final Uri uri = Uri.parse(START_URL);

        String provider = null;
        try {
            provider = CustomTabsClient.getPackageName(this, null);
        } catch (Exception ignored) { }

        if (provider == null) {
            openTab(uri);
            return;
        }

        connection = new CustomTabsServiceConnection() {
            @Override
            public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
                try { client.warmup(0); } catch (Exception ignored) { }
                openTab(uri);
            }

            @Override
            public void onServiceDisconnected(ComponentName name) { }
        };

        boolean bound;
        try {
            bound = CustomTabsClient.bindCustomTabsService(this, provider, connection);
        } catch (Exception e) {
            bound = false;
        }
        if (!bound) openTab(uri);
    }

    private void openTab(Uri uri) {
        try {
            CustomTabsIntent.Builder b = new CustomTabsIntent.Builder();
            b.setShowTitle(false);
            b.setUrlBarHidingEnabled(true);
            b.setToolbarColor(TOOLBAR);
            b.setNavigationBarColor(TOOLBAR);
            CustomTabsIntent intent = b.build();
            intent.launchUrl(this, uri);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) { }
        }
        finish();
    }

    @Override
    protected void onDestroy() {
        if (connection != null) {
            try { unbindService(connection); } catch (Exception ignored) { }
            connection = null;
        }
        super.onDestroy();
    }
}
