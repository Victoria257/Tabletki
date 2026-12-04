package ua.tabletky.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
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

        View decorView = getWindow().getDecorView();
        decorView.setBackgroundColor(Color.parseColor("#F6F8F9"));
        WindowCompat.getInsetsController(getWindow(), decorView).setAppearanceLightStatusBars(true);
        WindowCompat.getInsetsController(getWindow(), decorView).setAppearanceLightNavigationBars(true);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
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
    }
}
