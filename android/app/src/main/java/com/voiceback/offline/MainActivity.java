package com.voiceback.offline;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String APP = "https://" + HOST + "/web/index.html";
    private static final int CAMERA_CODE = 6;
    private WebView webView;
    private PermissionRequest pendingCamera;
    private boolean foreground;
    private boolean cameraApproved;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(16, 19, 27));
        if (Build.VERSION.SDK_INT >= 30) {
            webView.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets area = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(area.left, area.top, area.right, area.bottom);
                return insets;
            });
        } else {
            webView.setFitsSystemWindows(true);
        }
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/web/", path -> appFile("web/", path))
            .addPathHandler("/assets/", path -> appFile("assets/", path))
            .build();
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.isForMainFrame() || !APP.equals(request.getUrl().toString());
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (!APP.equals(url)) return;
                // Bundled assets are already available offline; no microphone permission exists.
                view.evaluateJavascript(
                    "document.getElementById('offlineInstall').hidden=true;" +
                    "document.getElementById('offlineStatus').textContent='App and bundled models work offline.';" +
                    "document.getElementById('listenStart').disabled=true;" +
                    "document.getElementById('listenerStatus').textContent='Listener microphone is not included in the Android demo.';",
                    null);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (!"GET".equals(request.getMethod()) || !trustedOrigin(request.getUrl()) ||
                    request.getUrl().getQuery() != null) return blocked();
                WebResourceResponse response = loader.shouldInterceptRequest(request.getUrl());
                return response != null ? response : blocked();
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handleCamera(request));
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                runOnUiThread(() -> { if (request == pendingCamera) { pendingCamera = null; cameraApproved = false; } });
            }
        });
        setContentView(webView);
        webView.loadUrl(APP);
    }

    private WebResourceResponse appFile(String prefix, String path) {
        if (!path.matches("[a-zA-Z0-9_/-]+\\.[a-zA-Z0-9]+")) return blocked();
        String lower = path.toLowerCase(Locale.ROOT);
        String mime;
        if (lower.endsWith(".html")) mime = "text/html";
        else if (lower.endsWith(".js") || lower.endsWith(".mjs")) mime = "text/javascript";
        else if (lower.endsWith(".css")) mime = "text/css";
        else if (lower.endsWith(".webmanifest")) mime = "application/manifest+json";
        else if (lower.endsWith(".svg")) mime = "image/svg+xml";
        else if (lower.endsWith(".wasm")) mime = "application/wasm";
        else if (lower.endsWith(".task")) mime = "application/octet-stream";
        else return blocked();
        try {
            String encoding = lower.endsWith(".wasm") || lower.endsWith(".task") ? null : "utf-8";
            WebResourceResponse response = new WebResourceResponse(mime, encoding, getAssets().open(prefix + path));
            java.util.Map<String, String> headers = new java.util.HashMap<>();
            headers.put("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; " +
                    "style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; " +
                    "connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; " +
                    "object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'");
            headers.put("X-Content-Type-Options", "nosniff");
            response.setResponseHeaders(headers);
            return response;
        } catch (IOException unavailable) {
            return blocked();
        }
    }

    private static boolean trustedOrigin(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) &&
            uri.getPort() == -1 && uri.getUserInfo() == null;
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
            java.util.Collections.emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
    }

    private void handleCamera(PermissionRequest request) {
        String[] resources = request.getResources();
        if (!foreground || webView == null || !APP.equals(webView.getUrl()) ||
            !trustedOrigin(request.getOrigin()) || resources.length != 1 ||
            !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0]) || pendingCamera != null) {
            request.deny();
        } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else {
            pendingCamera = request;
            requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA_CODE);
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] grants) {
        super.onRequestPermissionsResult(code, perms, grants);
        if (code != CAMERA_CODE || pendingCamera == null) return;
        cameraApproved = grants.length == 1 && grants[0] == PackageManager.PERMISSION_GRANTED;
        if (cameraApproved && !foreground) return; // Runtime dialog callback can precede onResume.
        finishPendingCamera();
    }

    private void finishPendingCamera() {
        PermissionRequest request = pendingCamera;
        pendingCamera = null;
        if (request == null) return;
        if (cameraApproved && foreground && webView != null && APP.equals(webView.getUrl())) {
            request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else {
            request.deny();
        }
        cameraApproved = false;
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        if (webView != null) webView.onResume();
        if (pendingCamera != null && cameraApproved) finishPendingCamera();
    }

    @Override protected void onPause() {
        foreground = false;
        if (webView != null) {
            if (pendingCamera == null) {
                webView.evaluateJavascript(
                    "document.getElementById('pause')?.click(); document.getElementById('listenStop')?.click();", null);
            }
            webView.onPause();
        }
        super.onPause();
    }

    @Override protected void onStop() {
        if (pendingCamera != null) {
            pendingCamera.deny();
            pendingCamera = null;
            cameraApproved = false;
        }
        // If the document was frozen before the pause action, replacing it revokes media anyway.
        if (webView != null) webView.loadUrl(APP);
        super.onStop();
    }

    @Override protected void onDestroy() {
        if (webView != null) {
            setContentView(new View(this));
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
