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
import javax.net.ssl.SSLParameters;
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
    public void setLang(String lang) { L10n.setLang(act, lang); }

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

    private String downloadUpdateFile(String url, String name) throws Exception {
        String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
        java.io.File dir = new java.io.File(act.getCacheDir(), "updates");
        dir.mkdirs();
        java.io.File out = new java.io.File(dir, safe);
        if (out.exists()) out.delete();
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(15000);
        c.setReadTimeout(120000);
        c.setRequestProperty("User-Agent", "FoxyNet/2.2.0 Android");
        int code = c.getResponseCode();
        if (code < 200 || code >= 400) throw new RuntimeException("HTTP " + code);
        InputStream is = c.getInputStream();
        java.io.FileOutputStream fos = new java.io.FileOutputStream(out);
        byte[] buf = new byte[16384]; int n;
        while ((n = is.read(buf)) > 0) fos.write(buf, 0, n);
        fos.close(); is.close(); c.disconnect();
        return out.getAbsolutePath();
    }

    @JavascriptInterface
    public String downloadFile(String url, String name) {
        try { return downloadUpdateFile(url, name); }
        catch (Throwable t) { return "ERR:" + (t.getMessage() == null ? t.toString() : t.getMessage()); }
    }

    @JavascriptInterface
    public void downloadUpdateFileAsync(final String id, final String url, final String name) {
        new Thread(() -> {
            try {
                String path = downloadUpdateFile(url, name);
                callback("__foxyUpdateFile", id, JSONObject.quote(path));
            } catch (Throwable t) {
                callback("__foxyUpdateFile", id, JSONObject.quote("ERR:" + (t.getMessage() == null ? t.toString() : t.getMessage())));
            }
        }, "foxy-update-download").start();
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
        c.setRequestProperty("User-Agent", "FoxyNet/2.2.0 Android");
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
            c.setRequestProperty("User-Agent", "FoxyNet/2.2.0 Android");
            c.setRequestProperty("Cache-Control", "no-cache");
            int code = c.getResponseCode();
            try { InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream(); if (is != null) is.close(); } catch (Throwable ignored) {}
            boolean ok = code >= 200 && code < (accept3xx ? 400 : 300);
            return ok ? (int) (System.currentTimeMillis() - t0) : -1;
        } catch (Throwable t) {
            return -1;
        } finally { if (c != null) c.disconnect(); }
    }

    private static final String[][] PROBE_TEMPLATES = {
            {"www.youtube.com", "FgMBAUABAAE8AwOGGKVm3cshw9PiLXXXcuYYRCj3Qn/1WcHM0LMZGOgVACCX98ieMEwmYaVkvb+QjEOgCFyc86isgrjDoHl4kg0/dwBiEwMTAhMBzKnMqMyqwDDALMAowCTAFMAKAJ8AawA5/4UAxACIAIEAnQA9ADUAwACEwC/AK8AnwCPAE8AJAJ4AZwAzAL4ARQCcADwALwC6AEHAEcAHAAUABMASwAgAFgAKAP8BAACRACsACQgDBAMDAwIDAQAzACYAJAAdACBEQub03DqQCVbYFoQiEUy4Z5dgAF0BG6hbtsXDcl+NNAAAABQAEgAAD3d3dy55b3V0dWJlLmNvbQALAAIBAAAKAAoACAAdABcAGAAZAA0AGAAWCAYGAQYDCAUFAQUDCAQEAQQDAgECAwAQAA4ADAJoMghodHRwLzEuMQ=="},
            {"redirector.googlevideo.com", "FgMBAUsBAAFHAwONg5mLc9D35gv2o9Kfjy0zrE92QZd2vNlzKEt9zCqJiiAXOFWtfOhpKQJPRcALzRyk8mCJfHKXQxbOjYEHcCjnOABiEwMTAhMBzKnMqMyqwDDALMAowCTAFMAKAJ8AawA5/4UAxACIAIEAnQA9ADUAwACEwC/AK8AnwCPAE8AJAJ4AZwAzAL4ARQCcADwALwC6AEHAEcAHAAUABMASwAgAFgAKAP8BAACcACsACQgDBAMDAwIDAQAzACYAJAAdACD0CINjB7w1XoxCuOrIN7J8l8xxMu011zFWfdtxprWaewAAAB8AHQAAGnJlZGlyZWN0b3IuZ29vZ2xldmlkZW8uY29tAAsAAgEAAAoACgAIAB0AFwAYABkADQAYABYIBgYBBgMIBQUBBQMIBAQBBAMCAQIDABAADgAMAmgyCGh0dHAvMS4x"},
            {"discord.com", "FgMBATwBAAE4AwOfT7iwxiiEsNO5aOXR/mDnLfOCAeEEAzxo5/RDjDytoCDpueYHheLzkz6G6JPFzADXoTDMWKDYkKGH4NrS2Wy66gBiEwMTAhMBzKnMqMyqwDDALMAowCTAFMAKAJ8AawA5/4UAxACIAIEAnQA9ADUAwACEwC/AK8AnwCPAE8AJAJ4AZwAzAL4ARQCcADwALwC6AEHAEcAHAAUABMASwAgAFgAKAP8BAACNACsACQgDBAMDAwIDAQAzACYAJAAdACBcTeguSkPvJ7S8dyuFLiguWe49lghaU2H8+Rm87M6oLQAAABAADgAAC2Rpc2NvcmQuY29tAAsAAgEAAAoACgAIAB0AFwAYABkADQAYABYIBgYBBgMIBQUBBQMIBAQBBAMCAQIDABAADgAMAmgyCGh0dHAvMS4x"},
            {"telegram.org", "FgMBAT0BAAE5AwPr+fxWCwux/PiJt94hX+AenEKZwwWjDbhPShRwxLZK2SAJqPH/UceSwobg/S0Im+RhZAF9GaRg9AQjAIvW4AsMewBiEwMTAhMBzKnMqMyqwDDALMAowCTAFMAKAJ8AawA5/4UAxACIAIEAnQA9ADUAwACEwC/AK8AnwCPAE8AJAJ4AZwAzAL4ARQCcADwALwC6AEHAEcAHAAUABMASwAgAFgAKAP8BAACOACsACQgDBAMDAwIDAQAzACYAJAAdACAp1699mLpAKJ8DxtYhvuAyEaQsJ9ie5UJtz6XvgDJnEwAAABEADwAADHRlbGVncmFtLm9yZwALAAIBAAAKAAoACAAdABcAGAAZAA0AGAAWCAYGAQYDCAUFAQUDCAQEAQQDAgECAwAQAA4ADAJoMghodHRwLzEuMQ=="},
            {"www.google.com", "FgMBAT8BAAE7AwPsYCdStfltwPX4y0OCIl8Xs9eEZup+eVSa2s5EUwjnhCDQ8My6bjgxeNEpHHjL3KkYeisboDRmeSti7F+OzsQIxgBiEwMTAhMBzKnMqMyqwDDALMAowCTAFMAKAJ8AawA5/4UAxACIAIEAnQA9ADUAwACEwC/AK8AnwCPAE8AJAJ4AZwAzAL4ARQCcADwALwC6AEHAEcAHAAUABMASwAgAFgAKAP8BAACQACsACQgDBAMDAwIDAQAzACYAJAAdACBJIMzAv1fUi2Ir+/67fPanttZdgPOM5FLMXt5XaaesdgAAABMAEQAADnd3dy5nb29nbGUuY29tAAsAAgEAAAoACgAIAB0AFwAYABkADQAYABYIBgYBBgMIBQUBBQMIBAQBBAMCAQIDABAADgAMAmgyCGh0dHAvMS4x"}
    };

    private static String probeTemplate(String host) {
        for (String[] p : PROBE_TEMPLATES) if (p[0].equals(host)) return p[1];
        return null;
    }

    private static void readFully(InputStream in, byte[] buf) throws Exception {
        int off = 0;
        while (off < buf.length) {
            int n = in.read(buf, off, buf.length - off);
            if (n <= 0) throw new RuntimeException("EOF");
            off += n;
        }
    }

    // Проба через локальный SOCKS5 ByeDPI: отправляем настоящий ClientHello (как у браузера/curl)
    // и ждём ServerHello. Так проверяется именно обход DPI для конкретного домена.
    private static int probeViaProxy(String host, int port) {
        String b64 = probeTemplate(host);
        if (b64 == null) return -1;
        byte[] tpl = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
        long t0 = System.currentTimeMillis();
        Socket s = null;
        try {
            s = new Socket();
            s.connect(new InetSocketAddress("127.0.0.1", port), 1500);
            s.setSoTimeout(2600);
            InputStream in = s.getInputStream();
            OutputStream os = s.getOutputStream();
            os.write(new byte[]{5, 1, 0}); os.flush();
            byte[] gr = new byte[2]; readFully(in, gr);
            if ((gr[0] & 255) != 5 || gr[1] != 0) return -1;
            byte[] hb = host.getBytes("UTF-8");
            byte[] req = new byte[7 + hb.length];
            req[0] = 5; req[1] = 1; req[2] = 0; req[3] = 3; req[4] = (byte) hb.length;
            System.arraycopy(hb, 0, req, 5, hb.length);
            int p = 5 + hb.length;
            req[p] = (byte) (443 >> 8); req[p + 1] = (byte) (443 & 255);
            os.write(req); os.flush();
            byte[] rep = new byte[4]; readFully(in, rep);
            if (rep[1] != 0) return -1;
            int atyp = rep[3] & 255;
            if (atyp == 1) readFully(in, new byte[6]);
            else if (atyp == 3) { byte[] l = new byte[1]; readFully(in, l); readFully(in, new byte[(l[0] & 255) + 2]); }
            else if (atyp == 4) readFully(in, new byte[18]);
            else return -1;
            os.write(tpl); os.flush();
            byte[] head = new byte[3];
            readFully(in, head);
            if ((head[0] & 255) == 0x16 && (head[1] & 255) == 3) return (int) (System.currentTimeMillis() - t0);
            return -1;
        } catch (Throwable t) {
            return -1;
        } finally {
            try { if (s != null) s.close(); } catch (Throwable ignored) {}
        }
    }

    private static int probeRetry(String host, int port) {
        int t = probeViaProxy(host, port);
        if (t < 0) t = probeViaProxy(host, port);
        return t;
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
                            int a = probeRetry("www.youtube.com", port);
                            int b = a >= 0 ? probeRetry("redirector.googlevideo.com", port) : -1;
                            res[0] = (a >= 0 && b >= 0) ? (a + b) : -1;
                        } else if (idx == 1) {
                            res[1] = probeRetry("discord.com", port);
                        } else if (idx == 2) {
                            res[2] = probeRetry("telegram.org", port);
                        } else {
                            res[3] = probeRetry("www.google.com", port);
                        }
                    } finally { latch.countDown(); }
                }).start();
            }
            try { latch.await(12, TimeUnit.SECONDS); } catch (Throwable ignored) {}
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
