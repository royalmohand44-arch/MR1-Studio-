package com.mr1.pdfstudio;

import android.annotation.TargetApi;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MR1WebViewClient extends WebViewClient {
    private static final String LOCAL_ASSET_HOST = "appassets.mr1studio.local";
    private final MainActivity mainActivity;

    public MR1WebViewClient(MainActivity mainActivity) {
        this.mainActivity = mainActivity;
    }

    private Map<String, String> buildCorsHeaders() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        headers.put("Access-Control-Allow-Headers", "*");
        headers.put("Cache-Control", "no-cache");
        return headers;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (request == null) {
            return null;
        }
        Uri url = request.getUrl();
        if (url == null) {
            return null;
        }
        String host = url.getHost();
        if (!LOCAL_ASSET_HOST.equalsIgnoreCase(host)) {
            return null;
        }

        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    200,
                    "OK",
                    buildCorsHeaders(),
                    new ByteArrayInputStream(new byte[0])
            );
        }

        String path = url.getPath();
        if (path == null) {
            path = "";
        }
        while (path.startsWith("/")) {
            path = path.substring(1);
        }
        if (path.isEmpty()) {
            path = "index.html";
        }

        AssetManager assets = mainActivity.getAssets();
        InputStream stream = null;
        try {
            stream = assets.open("www/" + path);
        } catch (IOException e) {
            if (!path.contains(".")) {
                try {
                    path = "index.html";
                    stream = assets.open("www/index.html");
                } catch (IOException ignored) {
                }
            }
        }

        if (stream == null) {
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    404,
                    "Not Found",
                    buildCorsHeaders(),
                    new ByteArrayInputStream(new byte[0])
            );
        }

        String lower = path.toLowerCase(Locale.US);
        String mime = "application/octet-stream";
        String encoding = null;

        if (lower.endsWith(".html") || lower.endsWith(".htm")) {
            mime = "text/html";
            encoding = "UTF-8";
        } else if (lower.endsWith(".js") || lower.endsWith(".mjs")) {
            mime = "text/javascript";
            encoding = "UTF-8";
        } else if (lower.endsWith(".css")) {
            mime = "text/css";
            encoding = "UTF-8";
        } else if (lower.endsWith(".svg")) {
            mime = "image/svg+xml";
            encoding = "UTF-8";
        } else if (lower.endsWith(".json") || lower.endsWith(".mr1exam")) {
            mime = "application/json";
            encoding = "UTF-8";
        } else if (lower.endsWith(".wasm")) {
            mime = "application/wasm";
        } else if (lower.endsWith(".woff2")) {
            mime = "font/woff2";
        } else if (lower.endsWith(".woff")) {
            mime = "font/woff";
        } else if (lower.endsWith(".ttf")) {
            mime = "font/ttf";
        } else if (lower.endsWith(".otf")) {
            mime = "font/otf";
        } else if (lower.endsWith(".png")) {
            mime = "image/png";
        } else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            mime = "image/jpeg";
        } else if (lower.endsWith(".webp")) {
            mime = "image/webp";
        } else if (lower.endsWith(".gif")) {
            mime = "image/gif";
        } else if (lower.endsWith(".ico")) {
            mime = "image/x-icon";
        } else if (lower.endsWith(".pdf")) {
            mime = "application/pdf";
        }

        return new WebResourceResponse(
                mime,
                encoding,
                200,
                "OK",
                buildCorsHeaders(),
                stream
        );
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        if (request == null || request.getUrl() == null) {
            return false;
        }
        return handleUriNavigation(request.getUrl());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, String url) {
        if (url == null || url.isEmpty()) {
            return false;
        }
        return handleUriNavigation(Uri.parse(url));
    }

    private boolean handleUriNavigation(Uri uri) {
        String host = uri.getHost();
        if (LOCAL_ASSET_HOST.equalsIgnoreCase(host)) {
            return false;
        }
        String scheme = uri.getScheme();
        if ("blob".equalsIgnoreCase(scheme) || "data".equalsIgnoreCase(scheme) || "about".equalsIgnoreCase(scheme)) {
            return false;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            mainActivity.startActivity(intent);
        } catch (Throwable ignored) {
        }
        return true;
    }

    @TargetApi(26)
    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        try {
            mainActivity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    mainActivity.initWebView();
                }
            });
        } catch (Throwable ignored) {
        }
        return true;
    }
}
