package ua.tabletky.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/**
 * Handles notification tray action buttons ("Прийнято", "Через 10 хв", "Через 1 год", "Пропустити")
 * completely silently in the background WITHOUT opening or focusing the app UI.
 */
public class TabletkyActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String actionId = intent.getStringExtra(TabletkyAlarmHelper.EXTRA_ACTION_ID);
        String raw = intent.getStringExtra(TabletkyAlarmHelper.EXTRA_ALARM_JSON);
        if (actionId == null || raw == null || raw.isEmpty()) return;

        try {
            JSONObject alarm = new JSONObject(raw);
            TabletkyAlarmHelper.handleBackgroundAction(context, actionId, alarm);
        } catch (Exception ignored) {}
    }
}
