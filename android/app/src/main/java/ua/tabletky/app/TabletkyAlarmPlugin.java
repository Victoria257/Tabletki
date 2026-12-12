package ua.tabletky.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "TabletkyAlarm")
public class TabletkyAlarmPlugin extends Plugin {
    private static volatile TabletkyAlarmPlugin activeInstance;
    private static volatile boolean appInForeground = false;
    private static volatile String pendingTapPayload = null;
    private static volatile String pendingIncomingBackup = null;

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

    public static void deliverIncomingBackupContent(String rawContent) {
        if (rawContent == null || rawContent.isEmpty()) return;
        pendingIncomingBackup = rawContent;
        TabletkyAlarmPlugin instance = activeInstance;
        if (instance != null) {
            try {
                JSObject payload = new JSObject();
                payload.put("content", rawContent);
                instance.notifyListeners("backupFileOpened", payload, true);
            } catch (Exception ignored) {}
        }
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

    @PluginMethod
    public void saveBackupFile(PluginCall call) {
        String rawName = call.getString("filename", "tabletky-backup.txt");
        String filename = (rawName == null || rawName.trim().isEmpty())
            ? "tabletky-backup.txt"
            : rawName.replaceAll("[^a-zA-Z0-9а-яА-ЯіїєґІЇЄҐ._-]", "_");
        String mimeType = call.getString("mimeType", "text/plain");
        Boolean isBase64 = call.getBoolean("isBase64", false);
        String content = call.getString("content", "");
        if (content == null || content.isEmpty()) {
            call.reject("Empty backup content");
            return;
        }

        Context context = getContext();
        try {
            byte[] bytes = Boolean.TRUE.equals(isBase64)
                ? Base64.decode(content, Base64.DEFAULT)
                : content.getBytes(StandardCharsets.UTF_8);
            String savedLocation;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType != null ? mimeType : "text/plain");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                ContentResolver resolver = context.getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("Could not create file in Downloads");
                    return;
                }
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) {
                        call.reject("Could not open output stream");
                        return;
                    }
                    os.write(bytes);
                    os.flush();
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                savedLocation = "Завантаження (Downloads)";
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null || (!dir.exists() && !dir.mkdirs())) {
                    dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                }
                if (dir == null) {
                    dir = context.getFilesDir();
                }
                if (!dir.exists()) {
                    dir.mkdirs();
                }
                File outFile = new File(dir, filename);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                savedLocation = dir.getName();
            }

            JSObject res = new JSObject();
            res.put("saved", true);
            res.put("filename", filename);
            res.put("location", savedLocation);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Не вдалося зберегти файл: " + e.getMessage());
        }
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String title = call.getString("title", "Аптечка");
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("Empty share text");
            return;
        }
        try {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("text/plain");
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            sendIntent.putExtra(Intent.EXTRA_TEXT, text);
            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Не вдалося відкрити меню поширення: " + e.getMessage());
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String title = call.getString("title", "Таблетки");
        String rawName = call.getString("filename", "tabletky-backup.txt");
        String filename = (rawName == null || rawName.trim().isEmpty())
            ? "tabletky-backup.txt"
            : rawName.replaceAll("[^a-zA-Z0-9а-яА-ЯіїєґІЇЄҐ._-]", "_");
        String mimeType = call.getString("mimeType", "text/plain");
        Boolean isBase64 = call.getBoolean("isBase64", false);
        String content = call.getString("content", "");
        if (content == null || content.isEmpty()) {
            call.reject("Empty file content");
            return;
        }

        Context context = getContext();
        try {
            File shareDir = new File(context.getCacheDir(), "shared_files");
            if (!shareDir.exists()) {
                shareDir.mkdirs();
            }
            File outFile = new File(shareDir, filename);
            byte[] bytes = Boolean.TRUE.equals(isBase64)
                ? Base64.decode(content, Base64.DEFAULT)
                : content.getBytes(StandardCharsets.UTF_8);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                outFile
            );

            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(mimeType != null ? mimeType : "text/plain");
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Не вдалося поділитися файлом: " + e.getMessage());
        }
    }

    @PluginMethod
    public void consumeIncomingBackup(PluginCall call) {
        String raw = pendingIncomingBackup;
        pendingIncomingBackup = null;
        JSObject res = new JSObject();
        if (raw != null && !raw.isEmpty()) {
            res.put("content", raw);
        }
        call.resolve(res);
    }

    @PluginMethod
    public void showInfoNotification(PluginCall call) {
        JSObject alarm = call.getObject("alarm");
        if (alarm != null) {
            try {
                alarm.put("isCabinetAlert", true);
                TabletkyAlarmHelper.showNotification(getContext(), alarm);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        JSObject snapshot = call.getObject("snapshot");
        if (snapshot != null) {
            TabletkyWidgetHelper.saveWidgetSnapshot(getContext(), snapshot);
        }
        call.resolve();
    }
}
