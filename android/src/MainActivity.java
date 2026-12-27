package org.artinx.soul;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import java.io.IOException;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/";
    private static final String CLOUD = "https://111.170.46.186:62719/";
    private boolean checking, checked;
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
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            if (!req.isForMainFrame()) return true;
            Uri u = req.getUrl();
            String url = u.toString();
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

    private JSONObject release() throws Exception {
        // Use the same Android network security configuration as the cloud WebView.
        HttpsURLConnection request = (HttpsURLConnection) new URL(CLOUD + "api/room/android/release.json").openConnection();
        request.setInstanceFollowRedirects(false);
        request.setConnectTimeout(4000);
        request.setReadTimeout(4000);
        request.setUseCaches(false);
        try {
            if (request.getResponseCode() != 200) throw new IOException();
            try (InputStream input = request.getInputStream()) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                byte[] buffer = new byte[1024];
                int n;
                while ((n = input.read(buffer)) != -1) {
                    if (body.size() + n > 4096) throw new IOException();
                    body.write(buffer, 0, n);
                }
                JSONObject data = new JSONObject(body.toString("UTF-8"));
                if (!getPackageName().equals(data.getString("package"))) throw new IOException();
                return data;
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
                long code = data.getLong("versionCode");
                String name = data.getString("versionName");
                runOnUiThread(() -> {
                    checking = false;
                    if (isFinishing() || isDestroyed() || !CLOUD.equals(room)) return;
                    checked = true;
                    if (code <= local.versionCode) return;
                    new AlertDialog.Builder(this).setTitle("发现新版本 " + name)
                        .setMessage("当前安卓版本 " + local.versionName + "，是否更新？")
                        .setNegativeButton("否", null)
                        .setPositiveButton("是", (d, i) -> new AlertDialog.Builder(this)
                            .setMessage("下载页面尚未开放，当前版本可以继续使用。")
                            .setPositiveButton("知道了", null).show()).show();
                });
            } catch (Exception unavailable) {
                // Joining the room does not depend on the version endpoint.
                runOnUiThread(() -> checking = false);
            }
        }, "artinx-version").start();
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
        if (web != null) { web.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null); web.onPause(); }
        super.onPause();
    }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }
}
