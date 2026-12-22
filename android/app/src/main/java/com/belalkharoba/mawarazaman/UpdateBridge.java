package com.belalkharoba.mawarazaman;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;

import java.io.File;

/**
 * جسر التحديث بين اللعبة (WebView) وأندرويد.
 * اللعبة بتنادي:
 *   MawarUpdate.versionCode()            -> رقم النسخة المثبتة
 *   MawarUpdate.downloadAndInstall(url)  -> تنزيل الحزمة وفتح شاشة التثبيت
 * وأندرويد بيرد على اللعبة من خلال:
 *   window.MawarUpdateHooks.progress(p)  -> نسبة التنزيل
 *   window.MawarUpdateHooks.installing() -> شاشة التثبيت اتفتحت
 *   window.MawarUpdateHooks.done()       -> التنزيل خلص
 *   window.MawarUpdateHooks.failed()     -> حصلت مشكلة
 */
public class UpdateBridge {

    private final MainActivity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final String fileName = "mawara-al-zaman-update.apk";

    UpdateBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public int versionCode() {
        try {
            android.content.pm.PackageInfo info = activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return (int) info.longVersionCode;
            }
            return info.versionCode;
        } catch (Exception error) {
            return 0;
        }
    }

    @JavascriptInterface
    public void downloadAndInstall(final String url) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    File dir = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    File file = new File(dir, fileName);
                    if (file.exists()) {
                        // ignore
                        boolean ignored = file.delete();
                    }

                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    request.setTitle("تحديث ما وراء الزمن");
                    request.setDescription("بينزّل النسخة الجديدة…");
                    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    request.setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, fileName);

                    DownloadManager manager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
                    if (manager == null) {
                        call("failed", null);
                        return;
                    }
                    long id = manager.enqueue(request);
                    watch(manager, id, file);
                } catch (Exception error) {
                    call("failed", null);
                }
            }
        });
    }

    private void watch(final DownloadManager manager, final long id, final File file) {
        final DownloadManager.Query query = new DownloadManager.Query().setFilterById(id);
        main.post(new Runnable() {
            int lastPercent = -1;

            @Override
            public void run() {
                Cursor cursor = null;
                try {
                    cursor = manager.query(query);
                    if (cursor != null && cursor.moveToFirst()) {
                        int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        long done = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                        long total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));

                        if (status == DownloadManager.STATUS_FAILED) {
                            cursor.close();
                            call("failed", null);
                            return;
                        }
                        if (status == DownloadManager.STATUS_SUCCESSFUL) {
                            cursor.close();
                            call("done", null);
                            install(file);
                            return;
                        }
                        if (total > 0) {
                            int percent = (int) ((done * 100) / total);
                            if (percent != lastPercent) {
                                lastPercent = percent;
                                call("progress", Integer.valueOf(percent));
                            }
                        }
                    }
                } catch (Exception ignored) {
                    // بنحاول تاني في الدورة اللي بعدها.
                } finally {
                    if (cursor != null) {
                        cursor.close();
                    }
                }
                main.postDelayed(this, 700);
            }
        });
    }

    private void install(File file) {
        try {
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            call("installing", null);
        } catch (Exception error) {
            call("failed", null);
        }
    }

    private void call(final String hook, final Integer value) {
        final String argument = value == null ? "" : String.valueOf(value);
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (activity.webView != null) {
                    activity.webView.evaluateJavascript(
                            "window.MawarUpdateHooks && window.MawarUpdateHooks." + hook + "(" + argument + ")", null);
                }
            }
        });
    }
}
