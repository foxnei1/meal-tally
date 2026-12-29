package dev.turntally.mealtally;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

// Only the system picker can choose a destination. Keep the potentially
// 16 MiB document out of the saved activity state and off shared temp storage.
@CapacitorPlugin(name = "MealBackup")
public class BackupPlugin extends Plugin {
    private Uri destination;

    @PluginMethod
    public void choose(PluginCall call) {
        destination = null;
        String name = call.getString("filename", "");
        if (!name.matches("[A-Za-z0-9-]{1,96}\\.json")) {
            call.reject("Invalid backup name");
            return;
        }
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, create, "chosen");
    }

    @ActivityCallback
    private void chosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        boolean selected = result.getResultCode() == Activity.RESULT_OK &&
            uri != null && "content".equals(uri.getScheme());
        destination = selected ? uri : null;
        JSObject reply = new JSObject();
        reply.put("selected", selected);
        call.resolve(reply);
    }

    @PluginMethod
    public void save(PluginCall call) {
        Uri uri = destination;
        destination = null;
        String text = call.getString("text");
        if (uri == null || text == null) {
            call.reject("Select a destination first");
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (output == null) throw new IOException();
            output.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException error) {
            call.reject("Could not write this file");
            return;
        }
        call.resolve();
    }
}
