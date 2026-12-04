package ua.tabletky.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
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
    public void getSoundStatus(PluginCall call) {
        Context context = getContext();
        String melody = call.getString("melody", "bell");
        TabletkyAlarmHelper.ensureChannels(context);

        boolean notificationsEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled();

        AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        String ringerMode = "normal";
        int notificationVolume = 1;
        int maxNotificationVolume = 7;

        if (am != null) {
            int mode = am.getRingerMode();
            if (mode == AudioManager.RINGER_MODE_SILENT) {
                ringerMode = "silent";
            } else if (mode == AudioManager.RINGER_MODE_VIBRATE) {
                ringerMode = "vibrate";
            } else {
                ringerMode = "normal";
            }
            notificationVolume = am.getStreamVolume(AudioManager.STREAM_NOTIFICATION);
            maxNotificationVolume = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION));
        }

        boolean dndMuted = false;
        boolean channelMuted = false;
        boolean channelVibrationEnabled = true;

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                int filter = nm.getCurrentInterruptionFilter();
                if (filter == NotificationManager.INTERRUPTION_FILTER_NONE) {
                    dndMuted = true;
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                String channelId = TabletkyAlarmHelper.getChannelId(melody, true);
                NotificationChannel channel = nm.getNotificationChannel(channelId);
                if (channel != null) {
                    if (channel.getImportance() == NotificationManager.IMPORTANCE_NONE || channel.getSound() == null) {
                        channelMuted = true;
                    }
                    channelVibrationEnabled = channel.shouldVibrate();
                }
            }
        }

        JSObject res = new JSObject();
        res.put("notificationsEnabled", notificationsEnabled);
        res.put("ringerMode", ringerMode);
        res.put("notificationVolume", notificationVolume);
        res.put("maxNotificationVolume", maxNotificationVolume);
        res.put("dndMuted", dndMuted);
        res.put("channelMuted", channelMuted);
        res.put("channelVibrationEnabled", channelVibrationEnabled);
        call.resolve(res);
    }

    @PluginMethod
    public void openSoundSettings(PluginCall call) {
        Context context = getContext();
        String target = call.getString("target", "sound");
        String melody = call.getString("melody", "bell");
        Intent intent;

        if ("channel".equals(target) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            intent.putExtra(Settings.EXTRA_CHANNEL_ID, TabletkyAlarmHelper.getChannelId(melody, true));
        } else if ("notifications".equals(target) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        } else {
            intent = new Intent(Settings.ACTION_SOUND_SETTINGS);
        }

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            } catch (Exception ignored) {}
        }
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
