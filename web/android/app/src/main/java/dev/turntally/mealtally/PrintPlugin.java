package dev.turntally.mealtally;

import android.content.Context;
import android.print.PrintManager;
import android.webkit.WebView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Print only the current bundled document, using its existing print stylesheet.
@CapacitorPlugin(name = "MealPrint")
public class PrintPlugin extends Plugin {
    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager printer = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                WebView view = getBridge().getWebView();
                if (printer == null || view == null || !view.isAttachedToWindow()) {
                    call.reject("Printing unavailable");
                    return;
                }
                String name = "Meal Tally";
                if (printer.print(name, view.createPrintDocumentAdapter(name), null) == null) {
                    call.reject("Could not open print preview");
                    return;
                }
                call.resolve();
            } catch (RuntimeException error) {
                call.reject("Could not open print preview");
            }
        });
    }
}
