package ua.tabletky.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import org.json.JSONObject;

public class TabletkyWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int widgetId : appWidgetIds) {
            Bundle options = appWidgetManager.getAppWidgetOptions(widgetId);
            TabletkyWidgetHelper.renderWidget(context, appWidgetManager, widgetId, options);
        }
        TabletkyWidgetHelper.scheduleNextWidgetRefresh(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        TabletkyWidgetHelper.renderWidget(context, appWidgetManager, appWidgetId, newOptions);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();

        if (TabletkyWidgetHelper.ACTION_WIDGET_DOSE_ACTION.equals(action)) {
            String actionId = intent.getStringExtra(TabletkyAlarmHelper.EXTRA_ACTION_ID);
            String raw = intent.getStringExtra(TabletkyAlarmHelper.EXTRA_ALARM_JSON);
            if (actionId != null && raw != null && !raw.isEmpty()) {
                try {
                    JSONObject alarm = new JSONObject(raw);
                    TabletkyAlarmHelper.handleBackgroundAction(context, actionId, alarm);
                } catch (Exception ignored) {}
            }
        } else if (
            TabletkyWidgetHelper.ACTION_WIDGET_REFRESH.equals(action)
            || Intent.ACTION_DATE_CHANGED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
        ) {
            TabletkyWidgetHelper.updateAllWidgets(context);
            TabletkyWidgetHelper.scheduleNextWidgetRefresh(context);
        }
    }
}
