package dev.turntally.mealtally;

import android.os.Bundle;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (bridge == null) return;
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            // Let WebView perform same-origin HTTP requests with its ordinary
            // cookie jar. Never load a remote document into the native bridge.
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (local(uri) && uri.getEncodedPath().startsWith("/api/")) {
                    if (!request.isForMainFrame()) return null;
                    return new WebResourceResponse("text/plain", "utf-8", null);
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (local(uri)) {
                    String path = uri.getEncodedPath();
                    return !("/".equals(path) || "/join".equals(path));
                }
                return !"https".equals(uri.getScheme()) || super.shouldOverrideUrlLoading(view, request);
            }
        });
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme())
            && "meal-tally.turntally-family.workers.dev".equals(uri.getEncodedAuthority())
            && uri.getEncodedPath() != null;
    }
}
