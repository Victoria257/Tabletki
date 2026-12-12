package ua.tabletky.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

public class TabletkyAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();

        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            TabletkyAlarmHelper.rescheduleAllSavedAlarms(context);
            TabletkyWidgetHelper.updateAllWidgets(context);
            TabletkyWidgetHelper.scheduleNextWidgetRefresh(context);
            return;
        }

        String raw = intent.getStringExtra(TabletkyAlarmHelper.EXTRA_ALARM_JSON);
        if (raw == null || raw.isEmpty()) return;

        try {
            JSONObject alarm = new JSONObject(raw);
            TabletkyAlarmHelper.showNotification(context, alarm);
            TabletkyAlarmPlugin.deliverForegroundAlarmIfActive(alarm);
            TabletkyWidgetHelper.updateAllWidgets(context);
            TabletkyWidgetHelper.scheduleNextWidgetRefresh(context);
        } catch (Exception ignored) {}
    }
}
