package com.zikr.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Downloads the new APK from the app's own HTTPS origin and hands it to the
 * system package installer. Android always shows its own install confirmation,
 * and only installs the file over the current app when the package id and the
 * signing key match and versionCode is higher, so no extra trust is added here.
 */
@CapacitorPlugin(name = "ZikrUpdater")
public class ZikrUpdaterPlugin extends Plugin {
    private static final long MIN_APK_BYTES = 1_000_000L;
    private static final long MAX_APK_BYTES = 400_000_000L;
    private volatile boolean busy = false;

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject result = new JSObject();
        result.put("allowed", canRequestInstalls());
        call.resolve(result);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Update URL must use HTTPS.");
            return;
        }
        if (!canRequestInstalls()) {
            Intent settings = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            JSObject result = new JSObject();
            result.put("status", "needs-permission");
            call.resolve(result);
            return;
        }
        if (busy) {
            call.reject("An update download is already running.");
            return;
        }
        busy = true;
        new Thread(() -> {
            try {
                File apk = download(url);
                Uri uri = FileProvider.getUriForFile(
                        getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(install);
                JSObject result = new JSObject();
                result.put("status", "installer-opened");
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Update download failed: " + error.getMessage());
            } finally {
                busy = false;
            }
        }).start();
    }

    private boolean canRequestInstalls() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || getContext().getPackageManager().canRequestPackageInstalls();
    }

    private File download(String url) throws Exception {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("cache directory unavailable");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        File target = new File(dir, "zikr-update.apk");

        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(30_000);
        connection.setInstanceFollowRedirects(true);
        try {
            if (connection.getResponseCode() != 200) {
                throw new Exception("server returned " + connection.getResponseCode());
            }
            long total = connection.getContentLengthLong();
            if (total > MAX_APK_BYTES) throw new Exception("file too large");
            long done = 0;
            long lastEmit = 0;
            try (InputStream in = connection.getInputStream();
                 FileOutputStream out = new FileOutputStream(target)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    done += read;
                    if (done > MAX_APK_BYTES) throw new Exception("file too large");
                    if (total > 0 && done - lastEmit > 512 * 1024) {
                        lastEmit = done;
                        JSObject progress = new JSObject();
                        progress.put("percent", (int) (done * 100 / total));
                        notifyListeners("progress", progress);
                    }
                }
            }
            if (done < MIN_APK_BYTES) throw new Exception("downloaded file is too small");
            return target;
        } finally {
            connection.disconnect();
        }
    }
}
