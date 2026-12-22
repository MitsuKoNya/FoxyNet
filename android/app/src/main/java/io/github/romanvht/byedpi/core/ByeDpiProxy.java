package io.github.romanvht.byedpi.core;

/** JNI-обёртка ByeDPI v17.3 (hufrea/byedpi). */
public class ByeDpiProxy {
    static { System.loadLibrary("byedpi"); }
    public native int jniStartProxy(String[] args);
    public native int jniStopProxy();
}
