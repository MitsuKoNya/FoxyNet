package ru.foxynet.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import io.github.romanvht.byedpi.core.ByeDpiProxy;
import io.github.oviron.libmihomo.Clash;
import io.github.oviron.libmihomo.InvokeInterface;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
import kotlin.jvm.functions.Function4;

public class FoxyVpnService extends VpnService {
    static volatile String state = "off";
    static volatile String error = "";
    static volatile long since = 0;
    static volatile String mode = "vpn";
    static volatile String[] pendingDpiArgs = null;

    private static final int NOTIF_ID = 1;
    private final ExecutorService exec = Executors.newSingleThreadExecutor();
    private volatile boolean stopping = false;
    private volatile boolean tunnelActive = false;
    private volatile ByeDpiProxy dpiProxy = null;
    private volatile Thread dpiThread = null;

    static void setError(String msg) {
        error = msg == null ? L10n.t("неизвестная ошибка", "unknown error") : msg;
        state = "error";
        since = 0;
    }

    static void setOff() {
        state = "off";
        error = "";
        since = 0;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        L10n.init(this);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel ch = new NotificationChannel("foxynet_vpn", "FoxyNet VPN", NotificationManager.IMPORTANCE_LOW);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? "START" : intent.getAction();
        if ("STOP".equals(action)) {
            stopping = true;
            state = "off";
            error = "";
            since = 0;
            try { exec.execute(this::stopAllInner); } catch (Throwable ignored) {}
            return START_NOT_STICKY;
        }
        final String m = "RESTART".equals(action) ? mode : ("START_DPI".equals(action) ? "dpi" : "vpn");
        mode = m;
        stopping = false;
        state = "connecting";
        error = "";
        since = 0;
        try { startForeground(NOTIF_ID, buildNotification()); } catch (Throwable ignored) {}
        try { exec.execute(() -> connectLoop(m)); } catch (Throwable t) { setError(t.getMessage()); }
        return START_STICKY;
    }

    private Notification buildNotification() {
        Intent i = new Intent(this, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, i, piFlags);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, "foxynet_vpn");
        else b = new Notification.Builder(this);
        String text = "dpi".equals(mode) ? L10n.t("Обход DPI включён", "DPI bypass on") : L10n.t("VPN подключён", "VPN connected");
        b.setContentTitle("FoxyNet").setContentText(text).setSmallIcon(R.drawable.ic_stat_foxynet).setContentIntent(pi).setOngoing(true).setOnlyAlertOnce(true);
        Intent stop = new Intent(this, FoxyVpnService.class);
        stop.setAction("STOP");
        PendingIntent stopPi = PendingIntent.getService(this, 11, stop, piFlags);
        Intent restart = new Intent(this, FoxyVpnService.class);
        restart.setAction("RESTART");
        PendingIntent restartPi = PendingIntent.getService(this, 12, restart, piFlags);
        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause, L10n.t("Остановить", "Stop"), stopPi).build());
        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_rotate, L10n.t("Перезагрузить", "Restart"), restartPi).build());
        return b.build();
    }

    private void connectLoop(String m) {
        try {
            stopResources();
            if (stopping) return;
            copyGeoAssets();
            if ("dpi".equals(m)) startByeDpi();
            if (stopping) { stopResources(); return; }
            File cfg = new File(getFilesDir(), "config.yaml");
            if (!cfg.exists() || cfg.length() == 0) throw new RuntimeException(L10n.t("Не найден профиль VPN", "VPN profile not found"));
            Clash.INSTANCE.load(getApplicationInfo().nativeLibraryDir);
            if (Clash.INSTANCE.bridgeABI() != Clash.EXPECTED_BRIDGE_ABI) throw new RuntimeException(L10n.t("Несовместимое ядро mihomo", "Incompatible mihomo core"));
            if (Clash.INSTANCE.isLoaded()) { try { Clash.INSTANCE.stopTun(); } catch (Throwable ignored) {} }
            String init = "{\"home-dir\":" + quote(getFilesDir().getAbsolutePath()) + ",\"version\":" + Build.VERSION.SDK_INT + ",\"memory-limit-mb\":0}";
            final CountDownLatch latch = new CountDownLatch(1);
            final String[] result = new String[1];
            Clash.INSTANCE.quickSetup(init, "{\"selected-map\": {}}", new InvokeInterface() {
                @Override public void onResult(String r) { result[0] = r; latch.countDown(); }
            });
            if (!latch.await(20, TimeUnit.SECONDS)) throw new RuntimeException(L10n.t("Ядро VPN не ответило", "VPN core did not respond"));
            if (result[0] != null && !result[0].isEmpty()) throw new RuntimeException(result[0]);
            if (stopping) { stopResources(); return; }
            VpnService.Builder b = new VpnService.Builder();
            b.setSession("FoxyNet");
            b.setMtu(1500);
            b.addAddress("172.19.0.1", 30);
            b.addRoute("0.0.0.0", 0);
            b.addDnsServer("1.1.1.1");
            b.addDnsServer("8.8.8.8");
            if ("vpn".equals(m)) applySplit(b);
            else { try { b.addDisallowedApplication(getPackageName()); } catch (Throwable ignored) {} }
            ParcelFileDescriptor pfd = b.establish();
            if (pfd == null) throw new RuntimeException(L10n.t("VPN разрешение не выдано", "VPN permission was not granted"));
            int fd = pfd.detachFd();
            Function1<Integer, Unit> protectFn = new Function1<Integer, Unit>() {
                @Override public Unit invoke(Integer socketFd) {
                    try { protect(socketFd.intValue()); } catch (Throwable ignored) {}
                    return Unit.INSTANCE;
                }
            };
            Function4<Integer, String, String, Integer, String> resolverFn = new Function4<Integer, String, String, Integer, String>() {
                @Override public String invoke(Integer protocol, String source, String target, Integer uid) { return ""; }
            };
            String err = Clash.INSTANCE.startTUN(fd, protectFn, resolverFn, "foxynet", "gvisor", "172.19.0.1/30", "1.1.1.1,8.8.8.8", 1500);
            if (err != null && !err.isEmpty()) throw new RuntimeException(err);
            tunnelActive = true;
            state = "on";
            error = "";
            since = System.currentTimeMillis();
            updateNotification();
        } catch (Throwable t) {
            if (stopping) {
                state = "off"; error = ""; since = 0;
            } else {
                error = t.getMessage() == null ? t.toString() : t.getMessage();
                state = "error";
                since = 0;
            }
            try { stopResources(); } catch (Throwable ignored) {}
            try { stopForeground(true); } catch (Throwable ignored) {}
            try { stopSelf(); } catch (Throwable ignored) {}
        }
    }

    private void copyGeoAssets() {
        try {
            String[] names = getAssets().list("geo");
            if (names == null) return;
            File dir = new File(getFilesDir(), "geo");
            if (!dir.exists()) dir.mkdirs();
            byte[] buf = new byte[32768];
            for (String name : names) {
                File out = new File(dir, name);
                if (out.exists() && out.length() > 0) continue;
                InputStream in = getAssets().open("geo/" + name);
                FileOutputStream fos = new FileOutputStream(out);
                int n;
                while ((n = in.read(buf)) > 0) fos.write(buf, 0, n);
                fos.close();
                in.close();
            }
        } catch (Throwable ignored) {}
    }

    private void applySplit(VpnService.Builder b) {
        String sm = "off";
        JSONArray apps = new JSONArray();
        try {
            File f = new File(getFilesDir(), "split.json");
            if (f.exists()) {
                byte[] data = new byte[(int) Math.min(f.length(), 65536)];
                java.io.FileInputStream in = new java.io.FileInputStream(f);
                int n = in.read(data);
                in.close();
                if (n > 0) {
                    JSONObject o = new JSONObject(new String(data, 0, n, "UTF-8"));
                    sm = o.optString("mode", "off");
                    apps = o.optJSONArray("apps");
                    if (apps == null) apps = new JSONArray();
                }
            }
        } catch (Throwable ignored) {}
        PackageManager pm = getPackageManager();
        if ("only".equals(sm) && apps.length() > 0) {
            int ok = 0;
            for (int i = 0; i < apps.length(); i++) {
                String pkg = apps.optString(i, "");
                if (pkg.isEmpty() || pkg.equals(getPackageName())) continue;
                try { b.addAllowedApplication(pkg); ok++; } catch (Throwable ignored) {}
            }
            if (ok > 0) return;
        }
        if ("except".equals(sm) && apps.length() > 0) {
            try { b.addDisallowedApplication(getPackageName()); } catch (Throwable ignored) {}
            for (int i = 0; i < apps.length(); i++) {
                String pkg = apps.optString(i, "");
                if (pkg.isEmpty() || pkg.equals(getPackageName())) continue;
                try { b.addDisallowedApplication(pkg); } catch (Throwable ignored) {}
            }
            return;
        }
        try { b.addDisallowedApplication(getPackageName()); } catch (Throwable ignored) {}
    }

    private static int argPort(String[] args, int def) {
        for (int i = 0; i < args.length - 1; i++) {
            if ("-p".equals(args[i]) || "--port".equals(args[i])) {
                try { return Integer.parseInt(args[i + 1]); } catch (Throwable ignored) {}
            }
        }
        return def;
    }

    private static String[] prependCiadpi(String[] args) {
        String[] out = new String[args.length + 1];
        out[0] = "ciadpi";
        System.arraycopy(args, 0, out, 1, args.length);
        return out;
    }

    private void startByeDpi() throws Exception {
        String[] args = pendingDpiArgs;
        if (args == null || args.length == 0) {
            args = new String[]{"ciadpi", "-i", "127.0.0.1", "-p", "1081", "-d", "1+s", "-t", "5"};
        }
        final int port = argPort(args, 1081);
        final String[] runArgs = args.length > 0 && "ciadpi".equals(args[0]) ? args : prependCiadpi(args);
        final ByeDpiProxy proxy = new ByeDpiProxy();
        dpiProxy = proxy;
        Thread th = new Thread(() -> {
            try { proxy.jniStartProxy(runArgs); } catch (Throwable ignored) {}
        }, "foxynet-byedpi");
        th.start();
        dpiThread = th;
        long deadline = System.currentTimeMillis() + 3500;
        boolean ok = false;
        while (System.currentTimeMillis() < deadline && !stopping) {
            try {
                Socket s = new Socket();
                try { s.connect(new InetSocketAddress("127.0.0.1", port), 150); ok = true; } finally { try { s.close(); } catch (Throwable ignored) {} }
                if (ok) break;
            } catch (Throwable ignored) {
                try { Thread.sleep(60); } catch (InterruptedException ie) { break; }
            }
        }
        if (!ok) throw new RuntimeException(L10n.t("ByeDPI не запустился", "ByeDPI did not start"));
    }

    private void stopResources() {
        tunnelActive = false;
        try { if (Clash.INSTANCE.isLoaded()) Clash.INSTANCE.stopTun(); } catch (Throwable ignored) {}
        ByeDpiProxy proxy = dpiProxy;
        dpiProxy = null;
        if (proxy != null) {
            try { proxy.jniStopProxy(); } catch (Throwable ignored) {}
        }
        Thread th = dpiThread;
        dpiThread = null;
        if (th != null) {
            try { th.join(1500); } catch (InterruptedException ignored) {}
        }
    }

    private void stopAllInner() {
        stopResources();
        try { stopForeground(true); } catch (Throwable ignored) {}
        try { stopSelf(); } catch (Throwable ignored) {}
    }

    private void updateNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, buildNotification());
        } catch (Throwable ignored) {}
    }

    private static String quote(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    @Override
    public void onRevoke() {
        stopping = true;
        state = "off"; error = ""; since = 0;
        try { exec.execute(this::stopAllInner); } catch (Throwable ignored) {}
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopping = true;
        try { exec.execute(this::stopResources); } catch (Throwable ignored) {}
        if (!state.equals("error")) { state = "off"; since = 0; }
        try { stopForeground(true); } catch (Throwable ignored) {}
        super.onDestroy();
    }
}
