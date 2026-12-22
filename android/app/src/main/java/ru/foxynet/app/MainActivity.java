package ru.foxynet.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.net.VpnService;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.widget.FrameLayout;
import android.widget.Toast;

public class MainActivity extends Activity {
    static final int REQ_VPN = 1001;
    static final int REQ_NOTIF = 1002;
    static final int REQ_FILE = 1003;
    private ValueCallback<Uri[]> fileCallback;
    private WebView web;
    private NativeBridge bridge;
    private String pendingConfig = null;
    private String pendingApk = null;
    private String pendingMode = "vpn";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        L10n.init(this);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIF);
        }
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(true);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) { try { fileCallback.onReceiveValue(null); } catch (Throwable ignored) {} }
                fileCallback = cb;
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    startActivityForResult(Intent.createChooser(i, L10n.t("Выберите файл", "Choose a file")), REQ_FILE);
                    return true;
                } catch (Throwable t) { fileCallback = null; return false; }
            }
        });
        bridge = new NativeBridge(this, web);
        web.addJavascriptInterface(bridge, "FoxyNative");
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        web.loadUrl("file:///android_asset/www/index.html");
        web.requestFocus();
    }

    void requestInstallApk(String path) {
        runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                    pendingApk = path;
                    Toast.makeText(this, L10n.t("Разрешите установку обновлений из FoxyNet и вернитесь", "Allow installing updates from FoxyNet and come back"), Toast.LENGTH_LONG).show();
                    Intent i = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                    return;
                }
                installApkNow(path);
            } catch (Throwable t) { Toast.makeText(this, L10n.t("Не удалось запустить установку: ", "Could not start installation: ") + t.getMessage(), Toast.LENGTH_LONG).show(); }
        });
    }

    private void installApkNow(String path) {
        try {
            java.io.File f = new java.io.File(path);
            Uri uri = ApkProvider.uriFor(this, f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Throwable t) { Toast.makeText(this, L10n.t("Не удалось запустить установку: ", "Could not start installation: ") + t.getMessage(), Toast.LENGTH_LONG).show(); }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pendingApk != null && (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls())) {
            String p = pendingApk; pendingApk = null;
            installApkNow(p);
        }
    }

    void startVpnFlow(String configJson) { startVpnFlow(configJson, null); }

    void startVpnFlow(String configJson, String splitJson) {
        runOnUiThread(() -> {
            try {
                java.io.File f = new java.io.File(getFilesDir(), "config.yaml");
                java.io.FileOutputStream out = new java.io.FileOutputStream(f);
                out.write(configJson.getBytes("UTF-8"));
                out.close();
                java.io.File sf = new java.io.File(getFilesDir(), "split.json");
                java.io.FileOutputStream sout = new java.io.FileOutputStream(sf);
                sout.write((splitJson == null ? "{\"mode\":\"off\",\"apps\":[]}" : splitJson).getBytes("UTF-8"));
                sout.close();
                pendingConfig = configJson;
                pendingMode = "vpn";
                Intent prep = VpnService.prepare(this);
                if (prep != null) startActivityForResult(prep, REQ_VPN);
                else startVpnServiceNow("vpn");
            } catch (Throwable t) {
                FoxyVpnService.setError(t.getMessage() == null ? t.toString() : t.getMessage());
            }
        });
    }

    void startDpiFlow(String configJson, String argsJson) {
        runOnUiThread(() -> {
            try {
                java.io.File f = new java.io.File(getFilesDir(), "config.yaml");
                java.io.FileOutputStream out = new java.io.FileOutputStream(f);
                out.write(configJson.getBytes("UTF-8"));
                out.close();
                org.json.JSONArray arr = new org.json.JSONArray(argsJson == null ? "[]" : argsJson);
                String[] args = new String[arr.length()];
                for (int i = 0; i < arr.length(); i++) args[i] = arr.optString(i, "");
                FoxyVpnService.pendingDpiArgs = args;
                pendingConfig = configJson;
                pendingMode = "dpi";
                Intent prep = VpnService.prepare(this);
                if (prep != null) startActivityForResult(prep, REQ_VPN);
                else startVpnServiceNow("dpi");
            } catch (Throwable t) {
                FoxyVpnService.setError(t.getMessage() == null ? t.toString() : t.getMessage());
            }
        });
    }

    private void startVpnServiceNow(String mode) {
        Intent svc = new Intent(this, FoxyVpnService.class);
        svc.setAction("dpi".equals(mode) ? "START_DPI" : "START");
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc); else startService(svc);
    }

    private void startVpnServiceNow() { startVpnServiceNow(pendingMode); }

    void stopVpnFlow() {
        runOnUiThread(() -> {
            try {
                Intent svc = new Intent(this, FoxyVpnService.class);
                svc.setAction("STOP");
                startService(svc);
            } catch (Throwable t) { FoxyVpnService.setOff(); }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_VPN) {
            if (resultCode == RESULT_OK) startVpnServiceNow();
            else FoxyVpnService.setError(L10n.t("VPN разрешение не выдано", "VPN permission denied"));
        } else if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                Uri[] res = (resultCode == RESULT_OK && data != null && data.getData() != null) ? new Uri[]{data.getData()} : null;
                fileCallback.onReceiveValue(res);
                fileCallback = null;
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else if (web != null && bridge != null) {
            // на Android «Назад» из настроек возвращает на главный экран
            web.evaluateJavascript("(function(){try{closeSettings()}catch(e){}})()", null);
        } else super.onBackPressed();
    }
}
