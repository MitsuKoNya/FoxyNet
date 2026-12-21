package io.github.dovecoteescapee.byedpi.core;

/** JNI-обёртка ByeDPI (локальный SOCKS5-прокси с DPI-десинхронизацией). */
public class ByeDpiProxy {
    static { System.loadLibrary("byedpi"); }
    public native int jniCreateSocketWithCommandLine(String[] args);
    public native int jniStartProxy(int fd);
    public native int jniStopProxy(int fd);
}
