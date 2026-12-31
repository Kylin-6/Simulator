package org.artinx.soul;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.os.ParcelFileDescriptor;
import java.io.RandomAccessFile;
import java.util.HashMap;
import java.util.zip.GZIPInputStream;
import org.json.JSONArray;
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
    private static final Uri UPDATE = Uri.parse("content://org.artinx.soul.update/game.apk");
    private boolean waitingPermission;
    private boolean checking, checked, resumed, probing;
    private String offer, updateDigest;
    private long updateSize;
    private int updateCode;
    private final AtomicBoolean cancelled = new AtomicBoolean();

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
        return releaseAsset(file, readTimeout, 0, 0);
    }
    private static HttpsURLConnection releaseAsset(String file, int readTimeout, long start, long size) throws IOException {
        URL url = new URL(RELEASES + "latest/download/" + file);
        for (int hop = 0; hop <= 2; hop++) {
            HttpsURLConnection request = (HttpsURLConnection) url.openConnection();
            request.setInstanceFollowRedirects(false);
            request.setConnectTimeout(4000);
            request.setReadTimeout(readTimeout);
            request.setUseCaches(false);
            request.setRequestProperty("User-Agent", "ARTINX-Soul");
            String range = start + "-" + (start + size - 1);
            if (size > 0) {
                request.setRequestProperty("Range", "bytes=" + range);
                request.setRequestProperty("Accept-Encoding", "identity");
            }
            boolean success = false;
            try {
                int status = request.getResponseCode();
                if (size == 0 ? status == 200 : status == 206 &&
                        String.valueOf(request.getHeaderField("Content-Range")).startsWith("bytes " + range + "/")) {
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
                    runOnUiThread(() -> { checking = false; });
                    return;
                }
                JSONObject apk = data.getJSONObject("apk");
                long size = apk.getLong("size");
                String digest = apk.getString("digest");
                if (!apkName((int) code).equals(apk.getString("name")) || size <= 0
                        || !digest.matches("sha256:[0-9a-f]{64}")) throw new IOException();
                updateCode = (int) code;
                updateSize = size;
                updateDigest = digest;
                File ready = new File(getCacheDir(), "game.apk");
                if (!verified(ready)) {
                    File temp = File.createTempFile("download-", ".apk", getCacheDir());
                    try {
                        JSONArray ref = data.optJSONArray("delta");
                        if (ref != null) {
                            try { patch(temp, ref); }
                            catch (IOException failure) { if (cancelled.get()) throw failure; }
                        }
                        if (!verified(temp)) download(temp);
                        if (!verified(temp) || !temp.renameTo(ready)) throw new IOException();
                    } finally { temp.delete(); }
                }
                runOnUiThread(() -> {
                    checking = false;
                    checked = true;
                    offer = "是否更新到 " + name + "？\\n更新包已校验，确认后将打开系统安装界面。";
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
        web.removeCallbacks(retryOffer);
        probing = true;
        web.evaluateJavascript("(()=>{const s=document.documentElement.dataset;return s.soulRound==='left'&&s.soulLobby==='1'&&!s.soulUpgrade&&!s.soulChecking&&!document.hidden})()", ready -> {
            probing = false;
            if (!resumed || web == null || isFinishing() || isDestroyed()) return;
            if (!"true".equals(ready) || url == null || !url.equals(web.getUrl())) {
                web.postDelayed(retryOffer, 1000);
                return;
            }
            new AlertDialog.Builder(this).setTitle("游戏更新").setMessage(offer)
                .setNegativeButton("稍后", null)
                .setPositiveButton("立即更新", (d, i) -> install()).show();
            offer = null;
        });
    }

    private void install() {
        try {
            if (!getPackageManager().canRequestPackageInstalls()) {
                waitingPermission = true;
                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())));
                return;
            }
            startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(UPDATE, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (RuntimeException failure) {
            waitingPermission = false;
            Toast.makeText(this, "无法打开安装界面，请检查安装权限", Toast.LENGTH_LONG).show();
        }
    }

    public static final class UpdateProvider extends ContentProvider {
        @Override public boolean onCreate() { return true; }
        @Override public String getType(Uri uri) { return "application/vnd.android.package-archive"; }
        @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws java.io.FileNotFoundException {
            if (!UPDATE.equals(uri) || !"r".equals(mode)) throw new java.io.FileNotFoundException();
            return ParcelFileDescriptor.open(new File(getContext().getCacheDir(), "game.apk"), ParcelFileDescriptor.MODE_READ_ONLY);
        }
        @Override public Cursor query(Uri uri, String[] fields, String selection, String[] args, String order) { return null; }
        @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
        @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
        @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    }

    private static String hex(byte[] digest) {
        StringBuilder result = new StringBuilder();
        for (byte b : digest) result.append(Character.forDigit((b & 255) >>> 4, 16)).append(Character.forDigit(b & 15, 16));
        return result.toString();
    }

    private boolean verified(File file) throws Exception {
        if (file.length() != updateSize) return false;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[65536];
            int n;
            while ((n = in.read(buffer)) != -1) digest.update(buffer, 0, n);
        }
        if (!("sha256:" + hex(digest.digest())).equals(updateDigest)) return false;
        PackageInfo apk = getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
        return apk != null && getPackageName().equals(apk.packageName) && apk.versionCode == updateCode;
    }

    private void copyRange(String name, long offset, long length, OutputStream out) throws IOException {
        if (cancelled.get()) throw new IOException();
        HttpsURLConnection request = releaseAsset(name, 30000, offset, length);
        try (InputStream in = request.getInputStream()) {
            byte[] bytes = new byte[65536];
            int count;
            while ((count = in.read(bytes)) != -1) {
                if (cancelled.get() || count > length) throw new IOException();
                out.write(bytes, 0, count);
                length -= count;
            }
            if (length != 0) throw new IOException();
        } finally { request.disconnect(); }
    }

    private void patch(File temp, JSONArray ref) throws Exception {
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        if (ref.getLong(1) <= 0 || ref.getLong(1) > 1048576) throw new IOException();
        copyRange("ARTINX-Soul.zip", ref.getLong(0), ref.getLong(1), raw);
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        if (!hex(digest.digest(raw.toByteArray())).equals(ref.getString(2))) throw new IOException();
        try (InputStream in = new GZIPInputStream(new java.io.ByteArrayInputStream(raw.toByteArray()))) {
            raw.reset();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) != -1) {
                if (raw.size() + n > 4194304) throw new IOException();
                raw.write(buffer, 0, n);
            }
        }
        JSONArray blocks = new JSONArray(raw.toString("UTF-8"));
        try (RandomAccessFile old = new RandomAccessFile(getApplicationInfo().sourceDir, "r");
             OutputStream out = new FileOutputStream(temp)) {
            HashMap<String,Long> offsets = new HashMap<>();
            byte[] buffer = new byte[524288];
            long size = old.length();
            for (long start = 0; start < size;) {
                if (cancelled.get()) throw new IOException();
                old.seek(start);
                int length = (int) Math.min(buffer.length, size - start);
                old.readFully(buffer, 0, length);
                for (int i = 65536; i + 1 < length; i++) {
                    if (buffer[i] == (byte)0xe3 && buffer[i+1] == (byte)0x93) { length = i + 2; break; }
                }
                digest.update(buffer, 0, length);
                offsets.put(hex(digest.digest()), start);
                start += length;
            }
            long pos = 0, missing = 0;
            for (int i = 0; i < blocks.length(); i++) {
                JSONArray block = blocks.getJSONArray(i);
                int length = block.getInt(0);
                if (length <= 0 || length > buffer.length || pos + length > updateSize) throw new IOException();
                Long source = offsets.get(block.getString(1));
                if (source == null) missing += length;
                else {
                    if (missing > 0) copyRange(apkName(updateCode), pos - missing, missing, out);
                    missing = 0;
                    old.seek(source);
                    old.readFully(buffer, 0, length);
                    out.write(buffer, 0, length);
                }
                pos += length;
            }
            if (missing > 0) copyRange(apkName(updateCode), pos - missing, missing, out);
        }
    }

    private void download(File temp) throws IOException {
        if (cancelled.get()) throw new IOException();
        HttpsURLConnection request = releaseAsset(apkName(updateCode), 30000);
        try (InputStream input = request.getInputStream(); OutputStream output = new FileOutputStream(temp)) {
            byte[] buf = new byte[65536];
            long total = 0;
            int n;
            while ((n = input.read(buf)) != -1) {
                if (cancelled.get() || n > updateSize - total) throw new IOException();
                output.write(buf, 0, n);
                total += n;
            }
        } finally { request.disconnect(); }
    }

    private final Runnable pollVersion = new Runnable() {
        @Override public void run() {
            checkVersion();
            if (web != null && resumed && !checked) web.postDelayed(this, 120000);
        }
    };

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
        resumed = false;
        if (web != null) { web.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null); web.onPause(); }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) { web.onResume(); web.removeCallbacks(pollVersion); pollVersion.run(); }
        if (waitingPermission) {
            waitingPermission = false;
            if (getPackageManager().canRequestPackageInstalls()) install();
        }
        offerUpdate();
    }
    @Override protected void onDestroy() {
        cancelled.set(true);
        if (web != null) web.removeCallbacks(pollVersion);
        if (web != null) { web.removeCallbacks(retryOffer); web.destroy(); }
        super.onDestroy();
    }
}
