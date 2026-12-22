package ru.foxynet.app;

import android.content.Context;

/** Small native-side localization helper, synchronized with the web UI language. */
final class L10n {
    private static volatile String lang = "ru";

    private L10n() {}

    static void init(Context c) {
        try {
            String v = c.getSharedPreferences("foxynet", Context.MODE_PRIVATE).getString("lang", null);
            if (v != null) setLang(v);
        } catch (Throwable ignored) {}
    }

    static void setLang(String value) {
        lang = "en".equals(value) ? "en" : "ru";
    }

    static void setLang(Context c, String value) {
        setLang(value);
        try {
            c.getSharedPreferences("foxynet", Context.MODE_PRIVATE).edit().putString("lang", lang).apply();
        } catch (Throwable ignored) {}
    }

    static boolean isEn() {
        return "en".equals(lang);
    }

    static String t(String ru, String en) {
        return isEn() ? en : ru;
    }
}
