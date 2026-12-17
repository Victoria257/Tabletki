package ua.tabletky.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TabletkyAlarmHelper {
    public static final String PREFS_NAME = "tabletky_alarm_prefs";
    public static final String KEY_SCHEDULED_ALARMS = "scheduled_alarms_v1";
    public static final String KEY_PENDING_ACTIONS = "pending_actions_v1";
    public static final String EXTRA_ALARM_JSON = "tabletky_alarm_json";
    public static final String EXTRA_ACTION_ID = "tabletky_action_id";
    public static final String EXTRA_TAP_PAYLOAD = "tabletky_tap_payload";

    private static final String CHANNEL_PREFIX = "tabletky_sound_";
    private static final String CHANNEL_SILENT = "tabletky_sound_silent";
    private static final int SNOOZE_ID_THRESHOLD = 1_850_000_000;

    private static final String[][] MELODY_CHANNELS = new String[][] {
        { "bell", "Нагадування · М'який дзвіночок", "melody_bell" },
        { "marimba", "Нагадування · Марімба", "melody_marimba" },
        { "crystal", "Нагадування · Кришталь", "melody_crystal" },
        { "morning", "Нагадування · Ранкова нота", "melody_morning" },
        { "alert", "Нагадування · Чіткий сигнал", "melody_alert" },
    };

    private TabletkyAlarmHelper() {}

    public static String normalizeMelody(String melody) {
        if (melody != null) {
            for (String[] entry : MELODY_CHANNELS) {
                if (entry[0].equals(melody)) {
                    return melody;
                }
            }
        }
        return "bell";
    }

    public static String getChannelId(String melody, boolean soundEnabled) {
        if (!soundEnabled) {
            return CHANNEL_SILENT;
        }
        return CHANNEL_PREFIX + normalizeMelody(melody);
    }

    private static Uri getSoundUri(Context context, String rawName) {
        return Uri.parse(
            ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/raw/" + rawName
        );
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        // Clean up legacy channels from earlier versions
        try {
            nm.deleteNotificationChannel("tabletky-reminders");
            nm.deleteNotificationChannel("tabletky-alarms-v2");
        } catch (Exception ignored) {}

        AudioAttributes audioAttrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        long[] vibPattern = new long[] { 0, 250, 120, 250, 120, 350 };

        for (String[] entry : MELODY_CHANNELS) {
            String channelId = CHANNEL_PREFIX + entry[0];
            String channelName = entry[1];
            String rawName = entry[2];

            NotificationChannel channel = new NotificationChannel(
                channelId,
                channelName,
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Нагадування про прийом ліків зі звуком");
            channel.setSound(getSoundUri(context, rawName), audioAttrs);
            channel.enableVibration(true);
            channel.setVibrationPattern(vibPattern);
            channel.enableLights(true);
            channel.setLightColor(Color.parseColor("#16A34A"));
            channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }

        NotificationChannel silentChannel = new NotificationChannel(
            CHANNEL_SILENT,
            "Нагадування без звуку",
            NotificationManager.IMPORTANCE_HIGH
        );
        silentChannel.setDescription("Тихі нагадування про прийом ліків");
        silentChannel.setSound(null, null);
        silentChannel.enableVibration(true);
        silentChannel.setVibrationPattern(vibPattern);
        silentChannel.enableLights(true);
        silentChannel.setLightColor(Color.parseColor("#16A34A"));
        silentChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(silentChannel);
    }

    private static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static JSONObject loadStoredAlarms(Context context) {
        String raw = getPrefs(context).getString(KEY_SCHEDULED_ALARMS, "{}");
        try {
            return new JSONObject(raw != null ? raw : "{}");
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void saveStoredAlarms(Context context, JSONObject map) {
        getPrefs(context).edit().putString(KEY_SCHEDULED_ALARMS, map.toString()).apply();
    }

    private static PendingIntent buildAlarmPendingIntent(Context context, int id, JSONObject alarm) {
        Intent intent = new Intent(context, TabletkyAlarmReceiver.class);
        intent.setAction("ua.tabletky.app.ALARM_TRIGGER_" + id);
        if (alarm != null) {
            intent.putExtra(EXTRA_ALARM_JSON, alarm.toString());
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, id, intent, flags);
    }

    public static void scheduleAlarm(Context context, JSONObject alarm) {
        int id = alarm.optInt("id", 0);
        long triggerAtMs = alarm.optLong("triggerAtMs", 0L);
        if (id == 0 || triggerAtMs <= System.currentTimeMillis()) return;

        JSONObject stored = loadStoredAlarms(context);
        try {
            stored.put(String.valueOf(id), alarm);
            saveStoredAlarms(context, stored);
        } catch (Exception ignored) {}

        scheduleWithAlarmManager(context, id, triggerAtMs, alarm);
    }

    private static void scheduleWithAlarmManager(Context context, int id, long triggerAtMs, JSONObject alarm) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        PendingIntent pi = buildAlarmPendingIntent(context, id, alarm);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        } else {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        }
    }

    public static void cancelAlarm(Context context, int id, boolean dismissVisible) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            PendingIntent pi = buildAlarmPendingIntent(context, id, null);
            am.cancel(pi);
            pi.cancel();
        }
        if (dismissVisible) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(id);
            }
        }
        JSONObject stored = loadStoredAlarms(context);
        if (stored.has(String.valueOf(id))) {
            stored.remove(String.valueOf(id));
            saveStoredAlarms(context, stored);
        }
    }

    public static void cancelAllBaseAlarms(Context context) {
        JSONObject stored = loadStoredAlarms(context);
        List<Integer> toRemove = new ArrayList<>();
        Iterator<String> keys = stored.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            try {
                int id = Integer.parseInt(key);
                if (id < SNOOZE_ID_THRESHOLD) {
                    toRemove.add(id);
                }
            } catch (NumberFormatException ignored) {}
        }
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        for (Integer id : toRemove) {
            if (am != null) {
                PendingIntent pi = buildAlarmPendingIntent(context, id, null);
                am.cancel(pi);
                pi.cancel();
            }
            stored.remove(String.valueOf(id));
        }
        saveStoredAlarms(context, stored);
    }

    public static int getTrayNotificationId(String doseKey, int fallbackId) {
        if (doseKey == null || doseKey.isEmpty()) {
            return fallbackId != 0 ? fallbackId : 1;
        }
        int hash = ("tray:" + doseKey).hashCode();
        int positive = (hash == Integer.MIN_VALUE) ? 1 : Math.abs(hash);
        return 1_000_000 + (positive % 800_000_000);
    }

    public static void cancelDoseAlarms(Context context, String doseKey, int extraNotificationId) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && extraNotificationId != 0) {
            nm.cancel(extraNotificationId);
        }
        if (doseKey == null || doseKey.isEmpty()) return;

        if (nm != null) {
            nm.cancel(getTrayNotificationId(doseKey, 0));
        }

        JSONObject stored = loadStoredAlarms(context);
        List<Integer> matchingIds = new ArrayList<>();
        Iterator<String> keys = stored.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject obj = stored.optJSONObject(key);
            if (obj != null && doseKey.equals(obj.optString("doseKey", ""))) {
                try {
                    matchingIds.add(Integer.parseInt(key));
                } catch (NumberFormatException ignored) {}
            }
        }

        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        for (Integer id : matchingIds) {
            if (am != null) {
                PendingIntent pi = buildAlarmPendingIntent(context, id, null);
                am.cancel(pi);
                pi.cancel();
            }
            if (nm != null) {
                nm.cancel(id);
            }
            stored.remove(String.valueOf(id));
        }
        saveStoredAlarms(context, stored);
    }

    public static void rescheduleAllSavedAlarms(Context context) {
        ensureChannels(context);
        JSONObject stored = loadStoredAlarms(context);
        long now = System.currentTimeMillis();
        List<String> expired = new ArrayList<>();
        Iterator<String> keys = stored.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject alarm = stored.optJSONObject(key);
            if (alarm == null) {
                expired.add(key);
                continue;
            }
            int id = alarm.optInt("id", 0);
            long triggerAtMs = alarm.optLong("triggerAtMs", 0L);
            if (id != 0 && triggerAtMs > now + 1000L) {
                scheduleWithAlarmManager(context, id, triggerAtMs, alarm);
            } else {
                expired.add(key);
            }
        }
        if (!expired.isEmpty()) {
            for (String k : expired) stored.remove(k);
            saveStoredAlarms(context, stored);
        }
    }

    public static void showNotification(Context context, JSONObject alarm) {
        ensureChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        int alarmId = alarm.optInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));
        String doseKey = alarm.optString("doseKey", "");
        int trayId = getTrayNotificationId(doseKey, alarmId);
        boolean isEn = "en".equals(alarm.optString("language", "uk"));
        String title = alarm.optString("title", isEn ? "Time to take medication" : "Час прийому ліків");
        String body = alarm.optString("body", "");
        String melody = normalizeMelody(alarm.optString("melody", "bell"));
        boolean soundEnabled = alarm.optBoolean("soundEnabled", true);
        boolean vibrationEnabled = alarm.optBoolean("vibrationEnabled", true);
        boolean afterOneHourSnooze = alarm.optBoolean("afterOneHourSnooze", false);
        boolean isTest = alarm.optBoolean("isTest", false);
        boolean isCabinetAlert = alarm.optBoolean("isCabinetAlert", false);
        boolean hideMedName = alarm.optBoolean("hideMedName", false);

        if (hideMedName && !isCabinetAlert) {
            if (isTest) {
                title = isEn ? "Test reminder" : "Тестове нагадування";
            } else if (title.startsWith("Повторне") || title.startsWith("Follow-up")) {
                title = isEn ? "Follow-up medication reminder" : "Повторне нагадування про прийом";
            } else if (title.startsWith("Нагадування") || title.startsWith("Reminder")) {
                title = isEn ? "Medication reminder" : "Нагадування про прийом";
            } else {
                title = isEn ? "Time to take medication" : "Час прийому ліків";
            }
        }

        String channelId = getChannelId(melody, soundEnabled);

        // Tapping notification body opens MainActivity and shows the reminder dialog (with full med name)
        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setAction("ua.tabletky.app.TAP_" + trayId);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        tapIntent.putExtra(EXTRA_TAP_PAYLOAD, alarm.toString());
        PendingIntent tapPendingIntent = PendingIntent.getActivity(
            context,
            trayId,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_stat_pill)
            .setColor(Color.parseColor("#16A34A"))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(tapPendingIntent);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            if (soundEnabled) {
                builder.setSound(getSoundUri(context, "melody_" + melody));
            }
            if (vibrationEnabled) {
                builder.setVibrate(new long[] { 0, 250, 120, 250, 120, 350 });
            }
        }

        // Action buttons use PendingIntent.getBroadcast so clicking them NEVER launches/opens the app!
        if (!isTest && !isCabinetAlert) {
            builder.addAction(
                buildSilentAction(context, trayId, "taken", isEn ? "Taken" : "Прийнято", alarm)
            );
            builder.addAction(
                buildSilentAction(context, trayId, "snooze_10", isEn ? "In 10 min" : "Через 10 хв", alarm)
            );
            if (afterOneHourSnooze) {
                builder.addAction(
                    buildSilentAction(context, trayId, "skip", isEn ? "Skip" : "Пропустити", alarm)
                );
            } else {
                builder.addAction(
                    buildSilentAction(context, trayId, "snooze_60", isEn ? "In 1 hr" : "Через 1 год", alarm)
                );
            }
        }

        // Use deterministic trayId per doseKey so follow-up reminders replace the single tray item instead of stacking duplicates
        nm.notify(trayId, builder.build());

        // Remove this fired alarm entry from pending map
        JSONObject stored = loadStoredAlarms(context);
        if (stored.has(String.valueOf(alarmId))) {
            stored.remove(String.valueOf(alarmId));
            saveStoredAlarms(context, stored);
        }
    }

    private static NotificationCompat.Action buildSilentAction(
        Context context,
        int notificationId,
        String actionId,
        String label,
        JSONObject alarm
    ) {
        Intent intent = new Intent(context, TabletkyActionReceiver.class);
        intent.setAction("ua.tabletky.app.ACTION_" + actionId + "_" + notificationId);
        intent.putExtra(EXTRA_ACTION_ID, actionId);
        intent.putExtra(EXTRA_ALARM_JSON, alarm.toString());

        int reqCode = notificationId ^ actionId.hashCode();
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Action.Builder(0, label, pi).build();
    }

    public static void handleBackgroundAction(Context context, String actionId, JSONObject alarm) {
        int id = alarm.optInt("id", 0);
        String doseKey = alarm.optString("doseKey", "");
        String medicationId = alarm.optString("medicationId", "");
        String date = alarm.optString("date", "");
        String scheduledTime = alarm.optString("scheduledTime", "");
        boolean prevAfterHour = alarm.optBoolean("afterOneHourSnooze", false);

        // Immediately dismiss tray notification and cancel any remaining alarms/follow-ups for this dose
        cancelDoseAlarms(context, doseKey, id);

        long now = System.currentTimeMillis();
        SimpleDateFormat isoFmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        isoFmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        String recordedAt = isoFmt.format(new Date(now));

        long snoozeUntilMs = 0L;
        boolean nextAfterHour = prevAfterHour;

        JSONObject actionEvent = new JSONObject();
        try {
            actionEvent.put("actionId", actionId);
            actionEvent.put("doseKey", doseKey);
            actionEvent.put("medicationId", medicationId);
            actionEvent.put("date", date);
            actionEvent.put("scheduledTime", scheduledTime);
            actionEvent.put("recordedAt", recordedAt);

            if ("snooze_10".equals(actionId) || "snooze_60".equals(actionId)) {
                int minutes = "snooze_60".equals(actionId) ? 60 : 10;
                nextAfterHour = "snooze_60".equals(actionId) || prevAfterHour;
                snoozeUntilMs = now + minutes * 60_000L;

                actionEvent.put("snoozeUntil", snoozeUntilMs);
                actionEvent.put("afterOneHourSnooze", nextAfterHour);

                scheduleSnoozeFamily(context, alarm, snoozeUntilMs, nextAfterHour);
            }
        } catch (Exception ignored) {}

        appendPendingAction(context, actionEvent);
        TabletkyWidgetHelper.applyNotificationActionToSnapshot(
            context,
            actionId,
            alarm,
            snoozeUntilMs,
            nextAfterHour,
            recordedAt
        );
        TabletkyAlarmPlugin.deliverBackgroundActionIfAlive(actionEvent);
    }

    public static void scheduleSnoozeFamily(
        Context context,
        JSONObject baseAlarm,
        long baseSnoozeMs,
        boolean afterOneHourSnooze
    ) {
        String doseKey = baseAlarm.optString("doseKey", "");
        int baseId = SNOOZE_ID_THRESHOLD + (Math.abs(("snooze:" + doseKey).hashCode()) % 200_000_000);
        int[] extraOffsetsMin = new int[] { 0, 10, 20 };

        for (int i = 0; i < extraOffsetsMin.length; i++) {
            try {
                JSONObject copy = new JSONObject(baseAlarm.toString());
                copy.put("id", baseId + i);
                copy.put("triggerAtMs", baseSnoozeMs + extraOffsetsMin[i] * 60_000L);
                copy.put("afterOneHourSnooze", afterOneHourSnooze);
                boolean hideMedName = copy.optBoolean("hideMedName", false);
                boolean isEn = "en".equals(copy.optString("language", "uk"));
                String medName = copy.optString("medName", "");
                if (hideMedName) {
                    copy.put("title", isEn ? "Medication reminder" : "Нагадування про прийом");
                } else if (!medName.isEmpty()) {
                    copy.put("title", (isEn ? "Reminder: " : "Нагадування: ") + medName);
                }
                scheduleAlarm(context, copy);
            } catch (Exception ignored) {}
        }
    }

    public static synchronized void appendPendingAction(Context context, JSONObject actionEvent) {
        SharedPreferences prefs = getPrefs(context);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        try {
            JSONArray arr = new JSONArray(raw != null ? raw : "[]");
            arr.put(actionEvent);
            prefs.edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static synchronized JSONArray peekPendingActions(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        try {
            return new JSONArray(raw != null ? raw : "[]");
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static synchronized JSONArray consumePendingActions(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        prefs.edit().putString(KEY_PENDING_ACTIONS, "[]").apply();
        try {
            return new JSONArray(raw != null ? raw : "[]");
        } catch (Exception e) {
            return new JSONArray();
        }
    }
}
