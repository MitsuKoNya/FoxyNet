package ru.foxynet.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.Socket;
import java.net.URL;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import android.content.pm.ResolveInfo;

import io.github.oviron.libmihomo.Clash;

public class NativeBridge {
    private final MainActivity act;
    private final WebView web;

    NativeBridge(MainActivity act, WebView web) { this.act = act; this.web = web; }

    private void callback(String fn, String id, String payloadJson) {
        final String js = "window." + fn + " && window." + fn + "(" + JSONObject.quote(id) + "," + payloadJson + ")";
        act.runOnUiThread(() -> { try { web.evaluateJavascript(js, null); } catch (Throwable ignored) {} });
    }

    @JavascriptInterface
    public void startVpn(String configJson, String splitJson) { act.startVpnFlow(configJson, splitJson); }

    @JavascriptInterface
    public void startDpi(String configJson, String argsJson) { act.startDpiFlow(configJson, argsJson); }

    @JavascriptInterface
    public void stopVpn() { act.stopVpnFlow(); }

    @JavascriptInterface
    public String filesDir() { return act.getFilesDir().getAbsolutePath(); }

    @JavascriptInterface
    public String listApps() {
        try {
            android.content.pm.PackageManager pm = act.getPackageManager();
            Map<String, String> map = new LinkedHashMap<>();
            List<ResolveInfo> all = new ArrayList<>();
            try {
                Intent i = new Intent(Intent.ACTION_MAIN, null);
                i.addCategory(Intent.CATEGORY_LAUNCHER);
                all.addAll(pm.queryIntentActivities(i, 0));
            } catch (Throwable ignored) {}
            try {
                Intent t = new Intent(Intent.ACTION_MAIN, null);
                t.addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER);
                all.addAll(pm.queryIntentActivities(t, 0));
            } catch (Throwable ignored) {}
            for (ResolveInfo ri : all) {
                if (ri == null || ri.activityInfo == null) continue;
                String pkg = ri.activityInfo.packageName;
                if (pkg == null || pkg.equals(act.getPackageName()) || pkg.isEmpty()) continue;
                if (map.containsKey(pkg)) continue;
                String label = "";
                try { label = String.valueOf(ri.loadLabel(pm)); } catch (Throwable ignored) {}
                if (label == null || label.trim().isEmpty() || "null".equals(label)) label = pkg;
                map.put(pkg, label);
            }
            List<Map.Entry<String, String>> entries = new ArrayList<>(map.entrySet());
            Collections.sort(entries, (a, b) -> String.CASE_INSENSITIVE_ORDER.compare(a.getValue(), b.getValue()));
            org.json.JSONArray arr = new org.json.JSONArray();
            for (Map.Entry<String, String> e : entries) {
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("pkg", e.getKey());
                o.put("name", e.getValue());
                arr.put(o);
            }
            return arr.toString();
        } catch (Throwable t) { return "[]"; }
    }

    @JavascriptInterface
    public String appFlavor() { return act.getPackageName().endsWith(".tv") ? "tv" : "phone"; }

    @JavascriptInterface
    public String downloadFile(String url, String name) {
        try {
            String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
            java.io.File dir = new java.io.File(act.getCacheDir(), "updates");
            dir.mkdirs();
            java.io.File out = new java.io.File(dir, safe);
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(15000);
            c.setReadTimeout(120000);
            c.setRequestProperty("User-Agent", "FoxyNet/2.1.1 Android");
            int code = c.getResponseCode();
            if (code < 200 || code >= 400) throw new RuntimeException("HTTP " + code);
            InputStream is = c.getInputStream();
            java.io.FileOutputStream fos = new java.io.FileOutputStream(out);
            byte[] buf = new byte[16384]; int n;
            while ((n = is.read(buf)) > 0) fos.write(buf, 0, n);
            fos.close(); is.close(); c.disconnect();
            return out.getAbsolutePath();
        } catch (Throwable t) {
            return "ERR:" + (t.getMessage() == null ? t.toString() : t.getMessage());
        }
    }

    @JavascriptInterface
    public void installApk(String path) { act.requestInstallApk(path); }

    @JavascriptInterface
    public String vpnState() {
        try {
            JSONObject o = new JSONObject();
            o.put("state", FoxyVpnService.state);
            o.put("error", FoxyVpnService.error);
            o.put("since", FoxyVpnService.since);
            o.put("mode", FoxyVpnService.mode);
            return o.toString();
        } catch (Throwable t) { return "{\"state\":\"off\",\"error\":\"\"}"; }
    }

    @JavascriptInterface
    public String traffic() {
        try {
            if (Clash.INSTANCE.isLoaded()) return Clash.INSTANCE.getTotalTraffic();
        } catch (Throwable ignored) {}
        return "{\"up\":0,\"down\":0}";
    }

    @JavascriptInterface
    public void toast(String msg) {
        act.runOnUiThread(() -> { try { Toast.makeText(act, msg, Toast.LENGTH_SHORT).show(); } catch (Throwable ignored) {} });
    }

    @JavascriptInterface
    public String getClipboard() {
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) act.getSystemService(android.content.Context.CLIPBOARD_SERVICE);
            if (cm == null || cm.getPrimaryClip() == null || cm.getPrimaryClip().getItemCount() == 0) return "";
            CharSequence cs = cm.getPrimaryClip().getItemAt(0).coerceToText(act);
            return cs == null ? "" : cs.toString();
        } catch (Throwable t) { return ""; }
    }

    @JavascriptInterface
    public void setClipboard(String text) {
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) act.getSystemService(android.content.Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("FoxyNet", text));
        } catch (Throwable ignored) {}
    }

    @JavascriptInterface
    public void openUrl(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Throwable ignored) {}
    }

    private static String readBody(HttpURLConnection c) throws Exception {
        InputStream is = c.getResponseCode() >= 400 ? c.getErrorStream() : c.getInputStream();
        if (is == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n, total = 0;
        while ((n = is.read(buf)) > 0 && total < 8 * 1024 * 1024) { out.write(buf, 0, n); total += n; }
        is.close();
        return out.toString("UTF-8");
    }

    private static String httpGetText(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(9000);
        c.setReadTimeout(15000);
        c.setRequestMethod("GET");
        c.setRequestProperty("User-Agent", "FoxyNet/2.1.1 Android");
        c.setRequestProperty("Accept", "*/*");
        try {
            int code = c.getResponseCode();
            if (code < 200 || code >= 400) throw new RuntimeException("HTTP " + code);
            return readBody(c);
        } finally { c.disconnect(); }
    }

    @JavascriptInterface
    public void httpGet(final String id, final String url) {
        new Thread(() -> {
            try {
                String text = httpGetText(url);
                callback("__foxyHttpOk", id, JSONObject.quote(text));
            } catch (Throwable t) {
                String msg = t.getMessage() == null ? t.toString() : t.getMessage();
                callback("__foxyHttpErr", id, JSONObject.quote(msg));
            }
        }, "foxy-http").start();
    }

    private static int checkUrl(String url, boolean accept3xx) {
        long t0 = System.currentTimeMillis();
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(7000);
            c.setReadTimeout(7000);
            c.setRequestMethod("GET");
            c.setRequestProperty("User-Agent", "FoxyNet/2.1.1 Android");
            c.setRequestProperty("Cache-Control", "no-cache");
            int code = c.getResponseCode();
            try { InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream(); if (is != null) is.close(); } catch (Throwable ignored) {}
            boolean ok = code >= 200 && code < (accept3xx ? 400 : 300);
            return ok ? (int) (System.currentTimeMillis() - t0) : -1;
        } catch (Throwable t) {
            return -1;
        } finally { if (c != null) c.disconnect(); }
    }

    private static int checkHttpsViaProxy(String host, String path, int port, boolean accept3xx) {
        long t0 = System.currentTimeMillis();
        Socket raw = null; SSLSocket ssl = null;
        try {
            Proxy proxy = new Proxy(Proxy.Type.SOCKS, new InetSocketAddress("127.0.0.1", port));
            raw = new Socket(proxy);
            raw.connect(InetSocketAddress.createUnresolved(host, 443), 2800);
            raw.setSoTimeout(3200);
            SSLSocketFactory f = (SSLSocketFactory) SSLSocketFactory.getDefault();
            ssl = (SSLSocket) f.createSocket(raw, host, 443, true);
            ssl.setSoTimeout(3200);
            ssl.startHandshake();
            OutputStream os = ssl.getOutputStream();
            String req = "GET " + path + " HTTP/1.1\r\nHost: " + host + "\r\nUser-Agent: FoxyNet/2.1.1 Android\r\nAccept: */*\r\nConnection: close\r\n\r\n";
            os.write(req.getBytes("UTF-8")); os.flush();
            BufferedReader br = new BufferedReader(new InputStreamReader(ssl.getInputStream(), "UTF-8"));
            String line = br.readLine();
            if (line == null) return -1;
            String[] parts = line.split(" ");
            if (parts.length < 2) return -1;
            int code = Integer.parseInt(parts[1]);
            boolean ok = code >= 200 && code < (accept3xx ? 400 : 300);
            return ok ? (int) (System.currentTimeMillis() - t0) : -1;
        } catch (Throwable t) {
            return -1;
        } finally {
            try { if (ssl != null) ssl.close(); } catch (Throwable ignored) {}
            try { if (raw != null) raw.close(); } catch (Throwable ignored) {}
        }
    }

    @JavascriptInterface
    public void proxyCheck(final String id, final int port) {
        new Thread(() -> {
            final long[] res = new long[]{-1, -1, -1, -1};
            final CountDownLatch latch = new CountDownLatch(4);
            for (int i = 0; i < 4; i++) {
                final int idx = i;
                new Thread(() -> {
                    try {
                        if (idx == 0) {
                            int a = checkHttpsViaProxy("www.youtube.com", "/generate_204", port, false);
                            int b = a >= 0 ? checkHttpsViaProxy("redirector.googlevideo.com", "/generate_204", port, false) : -1;
                            res[0] = (a >= 0 && b >= 0) ? (a + b) : -1;
                        } else if (idx == 1) {
                            res[1] = checkHttpsViaProxy("discord.com", "/api/v9/gateway", port, false);
                        } else if (idx == 2) {
                            res[2] = checkHttpsViaProxy("telegram.org", "/", port, true);
                        } else {
                            res[3] = checkHttpsViaProxy("www.google.com", "/generate_204", port, false);
                        }
                    } finally { latch.countDown(); }
                }).start();
            }
            try { latch.await(8, TimeUnit.SECONDS); } catch (Throwable ignored) {}
            try {
                JSONObject o = new JSONObject();
                o.put("youtube", res[0]);
                o.put("discord", res[1]);
                o.put("telegram", res[2]);
                o.put("google", res[3]);
                callback("__foxyProxyCheck", id, o.toString());
            } catch (Throwable ignored) {}
        }, "foxy-proxy-check").start();
    }

    @JavascriptInterface
    public void checkSites(final String id) {
        new Thread(() -> {
            final long[] res = new long[]{-1, -1, -1};
            final CountDownLatch latch = new CountDownLatch(3);
            String[] urls = new String[]{
                    "https://www.youtube.com/generate_204",
                    "https://discord.com/api/v9/gateway",
                    "https://telegram.org/"
            };
            for (int i = 0; i < 3; i++) {
                final int idx = i;
                new Thread(() -> {
                    try {
                        if (idx == 0) {
                            int a = checkUrl(urls[0], false);
                            int b = a >= 0 ? checkUrl("https://redirector.googlevideo.com/generate_204", false) : -1;
                            res[0] = (a >= 0 && b >= 0) ? (a + b) : -1;
                        } else if (idx == 1) {
                            res[1] = checkUrl(urls[1], false);
                        } else {
                            res[2] = checkUrl(urls[2], true);
                        }
                    } finally { latch.countDown(); }
                }).start();
            }
            try { latch.await(16, TimeUnit.SECONDS); } catch (Throwable ignored) {}
            try {
                JSONObject o = new JSONObject();
                o.put("youtube", res[0]);
                o.put("discord", res[1]);
                o.put("telegram", res[2]);
                callback("__foxyChecks", id, o.toString());
            } catch (Throwable ignored) {}
        }, "foxy-checks").start();
    }
}
