package com.mr1.pdfstudio;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST_CODE = 1001;
    private static final int STUDIO_BG_COLOR = 0xFF0F172A;
    public static final String APP_INDEX_URL = "https://appassets.mr1studio.local/index.html";

    private FrameLayout rootContainer;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        styleSystemBars();

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(STUDIO_BG_COLOR);
        rootContainer.setFitsSystemWindows(true);
        setContentView(rootContainer, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        initWebView();
    }

    private void styleSystemBars() {
        try {
            Window window = getWindow();
            if (window != null) {
                window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
                window.setStatusBarColor(STUDIO_BG_COLOR);
                window.setNavigationBarColor(STUDIO_BG_COLOR);
            }
        } catch (Throwable ignored) {
        }
    }

    public void initWebView() {
        try {
            if (rootContainer == null) {
                return;
            }
            rootContainer.removeAllViews();

            if (webView != null) {
                try {
                    webView.destroy();
                } catch (Throwable ignored) {
                }
                webView = null;
            }

            WebView wv = new WebView(this);
            wv.setBackgroundColor(STUDIO_BG_COLOR);

            WebSettings settings = wv.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setLoadWithOverviewMode(true);
            settings.setUseWideViewPort(true);
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

            String defaultUa = settings.getUserAgentString();
            if (defaultUa == null) {
                defaultUa = "Mozilla/5.0 (Linux; Android)";
            }
            settings.setUserAgentString(defaultUa + " MR1PDFStudioAndroid/2.3");

            wv.addJavascriptInterface(new MR1AndroidBridge(this), "MR1AndroidBridge");
            wv.setWebViewClient(new MR1WebViewClient(this));
            wv.setWebChromeClient(new MR1WebChromeClient(this));

            rootContainer.addView(wv, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
            ));

            this.webView = wv;
            wv.loadUrl(APP_INDEX_URL);
        } catch (Throwable t) {
            showFallbackErrorView(t);
        }
    }

    private void showFallbackErrorView(Throwable error) {
        if (rootContainer == null) {
            return;
        }
        rootContainer.removeAllViews();

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(STUDIO_BG_COLOR);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        layout.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("MR1 PDF Studio");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20f);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        TextView msg = new TextView(this);
        String detail = error != null && error.getMessage() != null
                ? error.getMessage()
                : "Android System WebView is updating or unavailable.";
        msg.setText("\nتعذر تهيئة عارض الويب في النظام (Android System WebView).\nيرجى التأكد من تحديث Android System WebView ثم إعادة المحاولة.\n\n" + detail + "\n");
        msg.setTextColor(0xFFCBD5E1);
        msg.setTextSize(14f);
        msg.setGravity(Gravity.CENTER);
        layout.addView(msg);

        Button retryBtn = new Button(this);
        retryBtn.setText("إعادة المحاولة / Retry");
        retryBtn.setOnClickListener(new android.view.View.OnClickListener() {
            @Override
            public void onClick(android.view.View v) {
                initWebView();
            }
        });
        layout.addView(retryBtn, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        ));

        rootContainer.addView(layout, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
    }

    public void openFileChooser(ValueCallback<Uri[]> callback) {
        if (this.filePathCallback != null) {
            try {
                this.filePathCallback.onReceiveValue(null);
            } catch (Throwable ignored) {
            }
        }
        this.filePathCallback = callback;

        try {
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            Intent chooser = Intent.createChooser(intent, "MR1 PDF Studio");
            startActivityForResult(chooser, FILE_CHOOSER_REQUEST_CODE);
        } catch (Throwable t) {
            if (this.filePathCallback != null) {
                try {
                    this.filePathCallback.onReceiveValue(null);
                } catch (Throwable ignored) {
                }
                this.filePathCallback = null;
            }
        }
    }

    public void triggerNativePrint(final String jobName) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (webView == null) {
                        return;
                    }
                    PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (printManager == null) {
                        return;
                    }
                    String safeJob = (jobName != null && !jobName.trim().isEmpty())
                            ? jobName.trim()
                            : "MR1-Exam-Document";
                    PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(safeJob);
                    PrintAttributes attrs = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .build();
                    printManager.print(safeJob, adapter, attrs);
                } catch (Throwable ignored) {
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST_CODE) {
            return;
        }
        ValueCallback<Uri[]> cb = this.filePathCallback;
        this.filePathCallback = null;
        if (cb == null) {
            return;
        }

        Uri[] results = null;
        try {
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clipData = data.getClipData();
                if (clipData != null && clipData.getItemCount() > 0) {
                    int count = clipData.getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = clipData.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
        } catch (Throwable ignored) {
        }

        try {
            cb.onReceiveValue(results);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onBackPressed() {
        try {
            if (webView != null && webView.canGoBack()) {
                webView.goBack();
                return;
            }
        } catch (Throwable ignored) {
        }
        super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            try {
                webView.onResume();
            } catch (Throwable ignored) {
            }
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            try {
                webView.onPause();
            } catch (Throwable ignored) {
            }
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            try {
                if (rootContainer != null) {
                    rootContainer.removeView(webView);
                }
                webView.destroy();
            } catch (Throwable ignored) {
            }
            webView = null;
        }
        super.onDestroy();
    }
}
