package com.mr1.pdfstudio;

import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

public class MR1WebChromeClient extends WebChromeClient {
    private final MainActivity mainActivity;

    public MR1WebChromeClient(MainActivity mainActivity) {
        this.mainActivity = mainActivity;
    }

    @Override
    public boolean onShowFileChooser(
            WebView webView,
            ValueCallback<Uri[]> filePathCallback,
            FileChooserParams fileChooserParams
    ) {
        mainActivity.openFileChooser(filePathCallback);
        return true;
    }
}
