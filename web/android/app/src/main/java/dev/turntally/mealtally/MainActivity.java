package dev.turntally.mealtally;

import android.content.ActivityNotFoundException;
import android.content.Intent;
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
        registerPlugin(PrintPlugin.class);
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
                    return !("/".equals(path) || "/join".equals(path)
                        || "/privacy/index.html".equals(path) || "/delete-account/index.html".equals(path));
                }
                if (request.isForMainFrame() && request.hasGesture() && "mailto".equals(uri.getScheme())
                    && "foxneil@gmail.com".equals(uri.getSchemeSpecificPart().split("\\?", 2)[0])) {
                    try {
                        startActivity(new Intent(Intent.ACTION_SENDTO, uri));
                    } catch (ActivityNotFoundException ignored) {
                        // Both help pages also show the address as selectable text.
                    }
                    return true;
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
