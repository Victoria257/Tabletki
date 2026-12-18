package ua.tabletky.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TabletkyAlarmPlugin.class);
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (!TabletkyAlarmPlugin.dispatchBackPressed()) {
                    finish();
                }
            }
        });

        View decorView = getWindow().getDecorView();
        decorView.setBackgroundColor(Color.parseColor("#F6F8F9"));
        WindowCompat.getInsetsController(getWindow(), decorView).setAppearanceLightStatusBars(true);
        WindowCompat.getInsetsController(getWindow(), decorView).setAppearanceLightNavigationBars(true);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        handleTapIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleTapIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        TabletkyAlarmPlugin.setAppInForeground(true);
    }

    @Override
    public void onPause() {
        TabletkyAlarmPlugin.setAppInForeground(false);
        super.onPause();
    }

    private void handleTapIntent(Intent intent) {
        if (intent == null) return;
        String tapPayload = intent.getStringExtra(TabletkyAlarmHelper.EXTRA_TAP_PAYLOAD);
        if (tapPayload != null && !tapPayload.isEmpty()) {
            intent.removeExtra(TabletkyAlarmHelper.EXTRA_TAP_PAYLOAD);
            TabletkyAlarmPlugin.deliverTapPayload(tapPayload);
        }

        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action) || Intent.ACTION_SEND.equals(action)) {
            android.net.Uri uri = intent.getData();
            if (uri == null && Intent.ACTION_SEND.equals(action)) {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            }
            if (uri != null) {
                try (java.io.InputStream is = getContentResolver().openInputStream(uri)) {
                    if (is != null) {
                        java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
                        byte[] data = new byte[8192];
                        int nRead;
                        while ((nRead = is.read(data, 0, data.length)) != -1) {
                            buffer.write(data, 0, nRead);
                        }
                        String content = new String(buffer.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
                        if (content.contains("\"tabletky\"") || content.contains("\"tabletky-cabinet\"")) {
                            intent.setAction(Intent.ACTION_MAIN);
                            intent.setData(null);
                            TabletkyAlarmPlugin.deliverIncomingBackupContent(content);
                        }
                    }
                } catch (Exception ignored) {}
            } else if (Intent.ACTION_SEND.equals(action)) {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (sharedText != null && (sharedText.contains("\"tabletky\"") || sharedText.contains("\"tabletky-cabinet\""))) {
                    intent.setAction(Intent.ACTION_MAIN);
                    TabletkyAlarmPlugin.deliverIncomingBackupContent(sharedText);
                }
            }
        }
    }
}
