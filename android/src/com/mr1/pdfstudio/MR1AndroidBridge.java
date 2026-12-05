package com.mr1.pdfstudio;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MR1AndroidBridge {
    private final MainActivity mainActivity;

    public MR1AndroidBridge(MainActivity mainActivity) {
        this.mainActivity = mainActivity;
    }

    private void showToast(final String message) {
        mainActivity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Toast.makeText(mainActivity, message, Toast.LENGTH_LONG).show();
                } catch (Throwable ignored) {
                }
            }
        });
    }

    @JavascriptInterface
    public void saveBase64File(final String base64Data, final String rawFileName, final String rawMimeType) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (base64Data == null || base64Data.isEmpty()) {
                        showToast("لا توجد بيانات لحفظ الملف / Empty file data");
                        return;
                    }

                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);

                    String fileName = (rawFileName != null && !rawFileName.trim().isEmpty())
                            ? rawFileName.trim()
                            : "MR1-Document.pdf";
                    fileName = fileName.replaceAll("[\\\\/:*?\"<>|]+", "-");

                    String mimeType = (rawMimeType != null && !rawMimeType.trim().isEmpty())
                            ? rawMimeType.trim()
                            : "application/pdf";

                    boolean savedViaMediaStore = false;
                    if (Build.VERSION.SDK_INT >= 29) {
                        try {
                            ContentResolver resolver = mainActivity.getContentResolver();
                            ContentValues values = new ContentValues();
                            values.put("_display_name", fileName);
                            values.put("mime_type", mimeType);
                            values.put("relative_path", Environment.DIRECTORY_DOWNLOADS);

                            Uri downloadsUri = Uri.parse("content://media/external/downloads");
                            Uri itemUri = resolver.insert(downloadsUri, values);
                            if (itemUri == null) {
                                itemUri = resolver.insert(Uri.parse("content://media/external_primary/downloads"), values);
                            }
                            if (itemUri != null) {
                                OutputStream out = resolver.openOutputStream(itemUri);
                                if (out != null) {
                                    try {
                                        out.write(bytes);
                                        out.flush();
                                        savedViaMediaStore = true;
                                    } finally {
                                        out.close();
                                    }
                                }
                            }
                        } catch (Throwable ignored) {
                        }
                    }

                    if (!savedViaMediaStore) {
                        File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                        if (!downloadsDir.exists()) {
                            downloadsDir.mkdirs();
                        }
                        File outFile = new File(downloadsDir, fileName);
                        FileOutputStream fos = new FileOutputStream(outFile);
                        try {
                            fos.write(bytes);
                            fos.flush();
                        } finally {
                            fos.close();
                        }
                    }

                    showToast("تم الحفظ في التنزيلات (Downloads): " + fileName);
                } catch (Throwable err) {
                    String msg = err.getMessage() != null ? err.getMessage() : err.toString();
                    showToast("تعذر حفظ الملف: " + msg);
                }
            }
        }).start();
    }

    @JavascriptInterface
    public void printCurrentPage(final String jobName) {
        mainActivity.triggerNativePrint(jobName);
    }
}
