package com.luoxi.deepseekchat;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 应用内更新通道。
 *
 * 设计要点：
 * - 网络请求走原生（HttpURLConnection），不受 WebView 的 HTTPS 混合内容限制，
 *   因此可以直接从局域网 http://<电脑IP>:8092 下载。
 * - 下载后校验 SHA256、包名，再用系统安装器覆盖安装。
 *   只要签名与本机已安装版本一致，Android 会原地升级、保留数据，不会卸载重装。
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final int CONNECT_TIMEOUT = 15000;
    private static final int READ_TIMEOUT = 60000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    /** 当前已安装版本的版本名与 versionCode */
    @PluginMethod
    public void getVersion(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionName", info.versionName);
            ret.put("versionCode", Build.VERSION.SDK_INT >= 28
                    ? info.getLongVersionCode()
                    : (long) info.versionCode);
            ret.put("packageName", getContext().getPackageName());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("读取版本失败: " + e.getMessage());
        }
    }

    /** 是否已允许「安装未知应用」（Android 8+ 必需） */
    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject ret = new JSObject();
        boolean allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || getContext().getPackageManager().canRequestPackageInstalls();
        ret.put("allowed", allowed);
        call.resolve(ret);
    }

    /** 跳到本应用的「安装未知应用」授权页 */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("无法打开授权页面: " + e.getMessage());
        }
    }

    /** 跳到本应用的系统设置页（麦克风等权限被拒绝后手动开启） */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("无法打开系统设置: " + e.getMessage());
        }
    }

    /** 原生 HTTP GET（返回文本），用于读取局域网上的 update.json */
    @PluginMethod
    public void fetchJson(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("缺少 url");
            return;
        }
        executor.execute(() -> {
            try {
                JSObject ret = new JSObject();
                ret.put("body", httpGetText(url));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("请求失败: " + e.getMessage());
            }
        });
    }

    /**
     * 下载 APK 后调用系统安装器。
     * 返回 { status: "installer_opened" }，随后由系统弹窗让用户确认覆盖安装。
     */
    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String url = call.getString("url");
        final String expectedSha256 = call.getString("sha256");
        if (url == null || url.isEmpty()) {
            call.reject("缺少 url");
            return;
        }
        executor.execute(() -> {
            File apk = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    call.reject("创建缓存目录失败");
                    return;
                }
                apk = new File(dir, "update.apk");
                if (apk.exists() && !apk.delete()) {
                    call.reject("无法覆盖旧的下载文件");
                    return;
                }
                downloadToFile(url, apk);

                if (expectedSha256 != null && !expectedSha256.isEmpty()) {
                    String actual = sha256(apk);
                    if (!actual.equalsIgnoreCase(expectedSha256)) {
                        apk.delete();
                        call.reject("APK 校验失败（SHA256 不匹配），已删除下载文件");
                        return;
                    }
                }

                PackageInfo archive = getContext().getPackageManager()
                        .getPackageArchiveInfo(apk.getAbsolutePath(), 0);
                if (archive == null) {
                    apk.delete();
                    call.reject("下载的文件不是有效的 APK");
                    return;
                }
                if (!archive.packageName.equals(getContext().getPackageName())) {
                    apk.delete();
                    call.reject("包名不匹配（" + archive.packageName + "），拒绝安装");
                    return;
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        && !getContext().getPackageManager().canRequestPackageInstalls()) {
                    call.reject("尚未允许安装未知应用，请先在设置里授权");
                    return;
                }

                Uri uri = FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        apk);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

                // 切回主线程再拉起系统安装器：避免后台线程启动 Activity 的限制
                final File installFile = apk;
                getActivity().runOnUiThread(() -> {
                    try {
                        getContext().startActivity(intent);
                        JSObject ret = new JSObject();
                        ret.put("status", "installer_opened");
                        PackageInfo archiveInfo = getContext().getPackageManager()
                                .getPackageArchiveInfo(installFile.getAbsolutePath(), 0);
                        ret.put("versionName", archiveInfo != null ? archiveInfo.versionName : null);
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject("拉起安装器失败: " + e.getMessage());
                    }
                });
            } catch (Exception e) {
                if (apk != null && apk.exists()) {
                    apk.delete();
                }
                call.reject("下载或安装失败: " + e.getMessage());
            }
        });
    }

    // ---------- 内部工具 ----------

    private String httpGetText(String url) throws Exception {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(CONNECT_TIMEOUT);
            conn.setReadTimeout(READ_TIMEOUT);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("HTTP " + code);
            }
            InputStream in = new BufferedInputStream(conn.getInputStream());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
            }
            in.close();
            return out.toString("UTF-8");
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private void downloadToFile(String url, File target) throws Exception {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(CONNECT_TIMEOUT);
            conn.setReadTimeout(READ_TIMEOUT);
            conn.setRequestMethod("GET");
            conn.connect();
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("HTTP " + code);
            }
            long total = conn.getContentLengthLong();
            InputStream in = new BufferedInputStream(conn.getInputStream());
            FileOutputStream out = new FileOutputStream(target);
            byte[] buf = new byte[16384];
            long received = 0;
            long lastNotify = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                received += n;
                long now = System.currentTimeMillis();
                if (now - lastNotify > 200) {
                    lastNotify = now;
                    JSObject progress = new JSObject();
                    progress.put("received", received);
                    progress.put("total", total > 0 ? total : -1);
                    notifyListeners("downloadProgress", progress);
                }
            }
            out.flush();
            out.close();
            in.close();
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        InputStream in = new BufferedInputStream(new java.io.FileInputStream(file));
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) {
            digest.update(buf, 0, n);
        }
        in.close();
        byte[] hash = digest.digest();
        StringBuilder sb = new StringBuilder();
        for (byte b : hash) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }
}
