package ua.tabletky.app;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "TabletkyAlarm")
public class TabletkyAlarmPlugin extends Plugin {
    private static volatile TabletkyAlarmPlugin activeInstance;
    private static volatile boolean appInForeground = false;
    private static volatile String pendingTapPayload = null;

    @Override
    public void load() {
        activeInstance = this;
        TabletkyAlarmHelper.ensureChannels(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void setAppInForeground(boolean inForeground) {
        appInForeground = inForeground;
    }

    public static void deliverTapPayload(String rawJson) {
        if (rawJson == null || rawJson.isEmpty()) return;
        TabletkyAlarmPlugin instance = activeInstance;
        if (instance != null) {
            try {
                JSObject payload = new JSObject(rawJson);
                instance.notifyListeners("alarmTapped", payload, true);
                return;
            } catch (Exception ignored) {}
        }
        pendingTapPayload = rawJson;
    }

    public static void deliverForegroundAlarmIfActive(JSONObject alarm) {
        if (!appInForeground) return;
        TabletkyAlarmPlugin instance = activeInstance;
        if (instance == null) return;
        try {
            JSObject payload = new JSObject(alarm.toString());
            instance.notifyListeners("alarmReceivedInForeground", payload, false);
        } catch (Exception ignored) {}
    }

    public static void deliverBackgroundActionIfAlive(JSONObject actionEvent) {
        TabletkyAlarmPlugin instance = activeInstance;
        if (instance == null) return;
        try {
            JSObject payload = new JSObject(actionEvent.toString());
            instance.notifyListeners("backgroundAction", payload, false);
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void initChannels(PluginCall call) {
        TabletkyAlarmHelper.ensureChannels(getContext());
        call.resolve();
    }

    @PluginMethod
    public void syncAlarms(PluginCall call) {
        TabletkyAlarmHelper.ensureChannels(getContext());
        TabletkyAlarmHelper.cancelAllBaseAlarms(getContext());

        JSArray alarms = call.getArray("alarms");
        if (alarms != null) {
            for (int i = 0; i < alarms.length(); i++) {
                JSONObject alarm = alarms.optJSONObject(i);
                if (alarm != null) {
                    TabletkyAlarmHelper.scheduleAlarm(getContext(), alarm);
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void scheduleSnooze(PluginCall call) {
        TabletkyAlarmHelper.ensureChannels(getContext());
        JSObject alarm = call.getObject("alarm");
        Long snoozeUntil = call.getLong("snoozeUntil");
        Boolean afterOneHour = call.getBoolean("afterOneHourSnooze", false);

        if (alarm != null && snoozeUntil != null) {
            String doseKey = alarm.optString("doseKey", "");
            TabletkyAlarmHelper.cancelDoseAlarms(getContext(), doseKey, 0);
            TabletkyAlarmHelper.scheduleSnoozeFamily(
                getContext(),
                alarm,
                snoozeUntil,
                Boolean.TRUE.equals(afterOneHour)
            );
        }
        call.resolve();
    }

    @PluginMethod
    public void cancelDose(PluginCall call) {
        String doseKey = call.getString("doseKey", "");
        TabletkyAlarmHelper.cancelDoseAlarms(getContext(), doseKey, 0);
        call.resolve();
    }

    @PluginMethod
    public void scheduleTest(PluginCall call) {
        TabletkyAlarmHelper.ensureChannels(getContext());
        JSObject alarm = call.getObject("alarm");
        if (alarm != null) {
            TabletkyAlarmHelper.scheduleAlarm(getContext(), alarm);
        }
        call.resolve();
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        JSONArray actions = TabletkyAlarmHelper.consumePendingActions(getContext());
        JSObject res = new JSObject();
        res.put("actions", actions);
        call.resolve(res);
    }

    @PluginMethod
    public void consumeTapPayload(PluginCall call) {
        String raw = pendingTapPayload;
        pendingTapPayload = null;
        JSObject res = new JSObject();
        if (raw != null && !raw.isEmpty()) {
            try {
                res.put("alarm", new JSObject(raw));
            } catch (Exception ignored) {}
        }
        call.resolve(res);
    }
}
