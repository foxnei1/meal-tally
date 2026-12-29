package dev.turntally.mealtally;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.content.Intent;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class PackagingTest {
    @Test public void appLinksAndAssets() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("dev.turntally.mealtally", context.getPackageName());
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        try (var html = context.getAssets().open("public/index.html")) {
            assertTrue(html.read() >= 0);
        }
        for (String path : new String[]{"/join", "/api/auth/android", "/api/kroger/cart/android", "/api/auth/callback", "/api/kroger/cart/callback", "/other"}) {
            Intent link = new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://meal-tally.turntally-family.workers.dev" + path));
            link.setPackage(context.getPackageName());
            boolean handled = !context.getPackageManager().queryIntentActivities(link, PackageManager.MATCH_DEFAULT_ONLY).isEmpty();
            assertEquals(path.equals("/join") || path.endsWith("/android"), handled);
        }
    }
}
