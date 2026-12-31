package org.artinx.soul;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Toast;
import java.io.IOException;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.security.MessageDigest;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/";
    private static final String CLOUD = "https://111.170.46.186:62719/";
    private static final String RELEASES = "https://github.com/SnowStain/Simulator/releases/";
    private static final int SAVE_APK = 1;
    private boolean checking, checked, resumed, probing;
    private String offer, updateDigest;
    private long updateSize;
    private int updateCode;
    private final AtomicBoolean cancelled = new AtomicBoolean();
    private AlertDialog progress;
    private WebView web;
    private volatile String room;

    private static boolean privateRoom(Uri u) {
        if (!("http".equals(u.getScheme()) || "https".equals(u.getScheme())) ||
                u.getUserInfo() != null || u.getHost() == null || u.getPort() > 65535 ||
                u.getPort() == 0 || !"/".equals(u.getPath()) || u.getQuery() != null) return false;
        String[] octets = u.getHost().split("\\.", -1);
        if (octets.length != 4) return false;
        for (String part : octets) {
            if (!part.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(part) > 255) return false;
        }
        int a = Integer.parseInt(octets[0]), b = Integer.parseInt(octets[1]);
        return a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31);
    }

    private static String mime(String path) {
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".glb")) return "model/gltf-binary";
        if (path.endsWith(".json") || path.startsWith("api/")) return "application/json";
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(path));
        return type == null ? "application/octet-stream" : type;
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), null);
    }

    private final class Client extends WebViewClient {
        @Override public void onPageFinished(WebView view, String url) { offerUpdate(); }
        @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) { offerUpdate(); }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            if (!req.isForMainFrame()) return true;
            Uri u = req.getUrl();
            String url = u.toString();
            // Older cloud pages navigate to the web player or reopen the guest lobby after logout.
            if (CLOUD.equals(room) && ("https://snowstain.github.io/Simulator/play/".equals(url)
                    || (CLOUD.equals(url) && CLOUD.equals(view.getUrl()) && !req.isRedirect()))) {
                room = null;
                view.loadUrl(HOME);
                return true;
            }
            if (url.startsWith(HOME)) { room = null; return false; }
            if (!CLOUD.equals(url) && !privateRoom(u)) return true;
            String origin = u.getScheme() + "://" + u.getAuthority() + "/";
            if (room != null && !origin.equals(room)) return true;
            room = origin;
            if (CLOUD.equals(origin)) checkVersion();
            return false;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            String url = u.toString(), selected = room;
            boolean local = url.startsWith(HOME);
            if (!local && (selected == null || !url.startsWith(selected))) return missing();
            String path = u.getPath();
            if (path == null || !path.startsWith("/") || path.contains("..") || path.contains("\\")) return missing();
            // Keep the native room origin for cookies, WebSockets and server-side origin checks.
            // TLS rooms provide their own admission page. HTTP rooms use the bundled touch UI.
            if (!local && ("https".equals(u.getScheme()) || path.startsWith("/api/"))) return null;
            if (!"GET".equals(req.getMethod())) return missing();
            String file = path.equals("/") ? (local ? "training.html" : "index.html") : path.substring(1);
            if (!local && !path.equals("/") && !path.startsWith("/assets/") && !path.equals("/favicon.svg")) return missing();
            try {
                InputStream stream = getAssets().open(file);
                String type = mime(file);
                return new WebResourceResponse(type, type.startsWith("text/") ? "UTF-8" : null, stream);
            } catch (IOException ex) {
                return missing();
            }
        }

        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) showError("页面加载失败，" + e.getDescription());
        }
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
            v.destroy(); web = null;
            showError("图形进程已停止，请重新打开机库。");
            return true;
        }
    }

    // GitHub resolves latest to a tag, then to this repository's signed asset URL.
    // Use the system trust store. The room's private CA is scoped to its own IP.
    private static boolean releaseRedirect(URL url, String file) {
        if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null || url.getRef() != null
                || (url.getPort() != -1 && url.getPort() != 443)) return false;
        String path = url.getPath();
        return ("github.com".equals(url.getHost()) && path.startsWith("/SnowStain/Simulator/releases/download/")
                && path.endsWith("/" + file) && url.getQuery() == null)
            || ("release-assets.githubusercontent.com".equals(url.getHost())
                && path.startsWith("/github-production-release-asset/1215006312/"));
    }

    private static HttpsURLConnection releaseAsset(String file, int readTimeout) throws IOException {
        URL url = new URL(RELEASES + "latest/download/" + file);
        for (int hop = 0; hop <= 2; hop++) {
            HttpsURLConnection request = (HttpsURLConnection) url.openConnection();
            request.setInstanceFollowRedirects(false);
            request.setConnectTimeout(4000);
            request.setReadTimeout(readTimeout);
            request.setUseCaches(false);
            request.setRequestProperty("User-Agent", "ARTINX-Soul");
            boolean success = false;
            try {
                int status = request.getResponseCode();
                if (status == 200) {
                    success = true;
                    return request;
                }
                String redirect = request.getHeaderField("Location");
                if (redirect == null || (status != 301 && status != 302 && status != 303
                        && status != 307 && status != 308)) throw new IOException();
                url = new URL(url, redirect);
                if (!releaseRedirect(url, file)) throw new IOException();
            } finally { if (!success) request.disconnect(); }
        }
        throw new IOException();
    }

    private static JSONObject release() throws Exception {
        HttpsURLConnection request = releaseAsset("android-release.json", 4000);
        try {
            try (InputStream input = request.getInputStream()) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                byte[] buffer = new byte[1024];
                int n;
                while ((n = input.read(buffer)) != -1) {
                    if (body.size() + n > 4096) throw new IOException();
                    body.write(buffer, 0, n);
                }
                return new JSONObject(body.toString("UTF-8"));
            }
        } finally { request.disconnect(); }
    }

    private void checkVersion() {
        if (checked || checking) return;
        checking = true;
        new Thread(() -> {
            try {
                PackageInfo local = getPackageManager().getPackageInfo(getPackageName(), 0);
                JSONObject data = release();
                if (!getPackageName().equals(data.getString("package"))) throw new IOException();
                long code = data.getLong("versionCode");
                if (code <= 0 || code > Integer.MAX_VALUE) throw new IOException();
                String name = data.getString("versionName");
                if (code <= local.versionCode) {
                    runOnUiThread(() -> { checking = false; checked = true; });
                    return;
                }
                JSONObject apk = data.getJSONObject("apk");
                long size = apk.getLong("size");
                String digest = apk.getString("digest");
                if (!apkName((int) code).equals(apk.getString("name")) || size <= 0
                        || !digest.matches("sha256:[0-9a-f]{64}")) throw new IOException();
                runOnUiThread(() -> {
                    checking = false;
                    checked = true;
                    updateCode = (int) code;
                    updateSize = size;
                    updateDigest = digest;
                    offer = "当前版本 " + local.versionName + "，可更新到 " + name
                            + "。\n选择保存位置后从 GitHub 下载并校验 APK，安装需手动打开文件。";
                    offerUpdate();
                });
            } catch (Exception unavailable) {
                // Joining the room does not depend on the version endpoint.
                runOnUiThread(() -> checking = false);
            }
        }, "artinx-version").start();
    }

    private static String apkName(int code) { return "ARTINX-Soul-mobile." + code + ".apk"; }

    private final Runnable retryOffer = this::offerUpdate;
    private void offerUpdate() {
        if (offer == null || probing || !resumed || web == null || isFinishing() || isDestroyed()) return;
        String url = web.getUrl();
        if (!HOME.equals(url) && !CLOUD.equals(url)) return;
        // Never interrupt selection, driving or an authenticated room. The launcher
        // changes history without reloading the page when returning to the hangar.
        web.removeCallbacks(retryOffer);
        probing = true;
        web.evaluateJavascript(HOME.equals(url)
            ? "!!document.querySelector('.bay-home .bay-modes') && !document.querySelector('.soul-arrival,.bay-loading,.bay-dialog')"
            : "!!document.querySelector('.room-layout')", ready -> {
            probing = false;
            if (!resumed || web == null || isFinishing() || isDestroyed() || !url.equals(web.getUrl())) return;
            if (!"true".equals(ready)) {
                if (HOME.equals(url)) web.postDelayed(retryOffer, 1000);
                return;
            }
            new AlertDialog.Builder(this).setTitle("发现新版本").setMessage(offer)
                .setNegativeButton("暂不更新", null)
                .setPositiveButton("下载 APK", (d, i) -> {
                    Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/vnd.android.package-archive").putExtra(Intent.EXTRA_TITLE, apkName(updateCode));
                    try { startActivityForResult(save, SAVE_APK); }
                    catch (android.content.ActivityNotFoundException | SecurityException e) {
                        Toast.makeText(this, "无法打开系统文件选择器", Toast.LENGTH_LONG).show();
                    }
                }).show();
            offer = null;
        });
    }

    private void download(File temp) throws Exception {
        if (cancelled.get()) throw new IOException();
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        HttpsURLConnection request = releaseAsset(apkName(updateCode), 15000);
        try {
            long length = request.getContentLengthLong();
            if (length >= 0 && length != updateSize) throw new IOException();
            long total = 0;
            try (InputStream input = request.getInputStream(); OutputStream output = new FileOutputStream(temp)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = input.read(buf)) != -1) {
                    if (cancelled.get() || n > updateSize - total) throw new IOException();
                    output.write(buf, 0, n);
                    digest.update(buf, 0, n);
                    total += n;
                    if (total / 1000000 != (total - n) / 1000000) {
                        String status = "已下载 " + total / 1000000 + " / " + updateSize / 1000000 + " MB";
                        runOnUiThread(() -> { if (progress != null) progress.setMessage(status); });
                    }
                }
            }
            if (total != updateSize) throw new IOException();
        } finally { request.disconnect(); }
        StringBuilder actual = new StringBuilder("sha256:");
        for (byte b : digest.digest()) actual.append(String.format("%02x", b & 255));
        if (!actual.toString().equals(updateDigest)) throw new IOException();
        PackageInfo apk = getPackageManager().getPackageArchiveInfo(temp.getPath(), 0);
        if (apk == null || !getPackageName().equals(apk.packageName) || apk.versionCode != updateCode)
            throw new IOException();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE_APK || result != RESULT_OK || data == null) return;
        Uri destination = data.getData();
        if (destination == null || !DocumentsContract.isDocumentUri(this, destination)) {
            Toast.makeText(this, "保存位置不可用，请选择系统文件管理器中的文件夹", Toast.LENGTH_LONG).show();
            return;
        }
        progress = new AlertDialog.Builder(this).setMessage("正在下载 " + apkName(updateCode))
            .setNegativeButton("取消", (d, i) -> cancelled.set(true))
            .setOnCancelListener(d -> cancelled.set(true)).show();
        new Thread(() -> {
            File temp = null;
            boolean saved = false, removed = false;
            try {
                temp = File.createTempFile("soul-update-", ".apk", getCacheDir());
                download(temp);
                // Only verified bytes reach the user-selected document.
                if (cancelled.get()) throw new IOException();
                runOnUiThread(() -> { if (progress != null) progress.setMessage("校验通过，正在保存安装包"); });
                try (InputStream input = new FileInputStream(temp);
                     OutputStream output = getContentResolver().openOutputStream(destination, "w")) {
                    if (output == null) throw new IOException();
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = input.read(buf)) != -1) {
                        if (cancelled.get()) throw new IOException();
                        output.write(buf, 0, n);
                    }
                }
                if (cancelled.get()) throw new IOException();
                saved = true;
            } catch (Exception failure) {
                try { removed = DocumentsContract.deleteDocument(getContentResolver(), destination); }
                catch (Exception ignored) { /* Some document providers cannot delete. */ }
            } finally {
                if (temp != null) temp.delete();
                String notice = saved ? "APK 已校验并保存，请在文件管理器中打开安装"
                    : !removed ? "未保存完整安装包，请在文件管理器中删除未完成的文件"
                    : cancelled.get() ? null : "下载、校验或保存失败，请检查网络和存储空间后重新打开游戏";
                runOnUiThread(() -> {
                    if (progress != null) { progress.dismiss(); progress = null; }
                    if (notice != null && !isDestroyed()) Toast.makeText(this, notice, Toast.LENGTH_LONG).show();
                });
            }
        }, "artinx-download").start();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putInt("apkVersion", updateCode);
        state.putLong("apkSize", updateSize);
        state.putString("apkDigest", updateDigest);
    }

    private void showError(String message) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this).setTitle("ARTINX-Soul").setMessage(message)
            .setCancelable(false).setPositiveButton("返回机库", (d, i) -> recreate()).show();
    }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xff0f091f);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 28) {
                android.view.DisplayCutout cut = insets.getDisplayCutout();
                view.setPadding(cut == null ? 0 : cut.getSafeInsetLeft(), 0,
                                cut == null ? 0 : cut.getSafeInsetRight(), 0);
            }
            return insets;
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Client());
        setContentView(web);
        web.loadUrl(HOME);
        if (saved != null) {
            updateCode = saved.getInt("apkVersion");
            updateSize = saved.getLong("apkSize");
            updateDigest = saved.getString("apkDigest");
        }
        if (updateCode > 0 && updateSize > 0 && updateDigest != null) checked = true;
        else checkVersion();
    }
    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("window.soulBack?.() === true", handled -> {
            if ("true".equals(handled)) return;
            if (room != null && web != null) { room = null; web.loadUrl(HOME); }
            else moveTaskToBack(true);
        });
    }
    @Override protected void onPause() {
        resumed = false;
        if (web != null) { web.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null); web.onPause(); }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) web.onResume();
        offerUpdate();
    }
    @Override protected void onDestroy() {
        cancelled.set(true);
        if (progress != null) { progress.dismiss(); progress = null; }
        if (web != null) { web.removeCallbacks(retryOffer); web.destroy(); }
        super.onDestroy();
    }
}
