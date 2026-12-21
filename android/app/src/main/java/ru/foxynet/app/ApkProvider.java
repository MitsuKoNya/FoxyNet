package ru.foxynet.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;

/** Отдаёт скачанный APK обновления через content:// для установщика Android. */
public class ApkProvider extends ContentProvider {
    static Uri uriFor(android.content.Context ctx, File file) {
        return new Uri.Builder().scheme("content").authority(ctx.getPackageName() + ".apkprovider").appendPath(file.getName()).build();
    }

    @Override public boolean onCreate() { return true; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws java.io.FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (name == null) throw new java.io.FileNotFoundException("no name");
        File dir = new File(getContext().getCacheDir(), "updates");
        File f = new File(dir, name);
        if (!f.exists()) throw new java.io.FileNotFoundException(f.getAbsolutePath());
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public String getType(Uri uri) { return "application/vnd.android.package-archive"; }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) { return null; }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }
}
