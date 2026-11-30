package com.abarrotesiq.pos;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

/**
 * Actividad nativa Android 100% local (Offline-First).
 * Ejecuta siempre la aplicación instalada localmente en el dispositivo sin depender de internet;
 * los registros se guardan localmente en el dispositivo y se sincronizan en segundo plano con la nube cuando hay red.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
        }
    }
}
