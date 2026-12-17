package ua.tabletky.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.SweepGradient;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TabletkyWidgetHelper {
    public static final String KEY_WIDGET_SNAPSHOT = "widget_snapshot_v1";
    public static final String ACTION_WIDGET_DOSE_ACTION = "ua.tabletky.app.WIDGET_DOSE_ACTION";
    public static final String ACTION_WIDGET_REFRESH = "ua.tabletky.app.WIDGET_REFRESH";
    private static final int WIDGET_REFRESH_REQ_CODE = 2_099_111_222;

    private static final String[] UK_WEEKDAYS = new String[] {
        "",
        "Неділя",
        "Понеділок",
        "Вівторок",
        "Середа",
        "Четвер",
        "Пʼятниця",
        "Субота",
    };

    private static final String[] EN_WEEKDAYS = new String[] {
        "",
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
    };

    private static final String[] UK_MONTHS_GENITIVE = new String[] {
        "січня",
        "лютого",
        "березня",
        "квітня",
        "травня",
        "червня",
        "липня",
        "серпня",
        "вересня",
        "жовтня",
        "листопада",
        "грудня",
    };

    private static final String[] EN_MONTHS = new String[] {
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    };

    private static final int[] CHIP_IDS = new int[] {
        R.id.widget_chip_0,
        R.id.widget_chip_1,
        R.id.widget_chip_2,
        R.id.widget_chip_3,
    };
    private static final int[] CHIP_TIME_IDS = new int[] {
        R.id.widget_chip_0_time,
        R.id.widget_chip_1_time,
        R.id.widget_chip_2_time,
        R.id.widget_chip_3_time,
    };
    private static final int[] CHIP_TITLE_IDS = new int[] {
        R.id.widget_chip_0_title,
        R.id.widget_chip_1_title,
        R.id.widget_chip_2_title,
        R.id.widget_chip_3_title,
    };
    private static final int[] CHIP_ICON_IDS = new int[] {
        R.id.widget_chip_0_icon,
        R.id.widget_chip_1_icon,
        R.id.widget_chip_2_icon,
        R.id.widget_chip_3_icon,
    };
    private static final int[] CHIP_STATUS_IDS = new int[] {
        R.id.widget_chip_0_status,
        R.id.widget_chip_1_status,
        R.id.widget_chip_2_status,
        R.id.widget_chip_3_status,
    };

    private TabletkyWidgetHelper() {}

    private static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(TabletkyAlarmHelper.PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized void saveWidgetSnapshot(Context context, JSONObject snapshot) {
        if (snapshot == null) return;
        try {
            // Re-apply any not-yet-consumed background/widget actions so opening the app never briefly reverts state
            JSONArray pending = TabletkyAlarmHelper.peekPendingActions(context);
            if (pending != null && pending.length() > 0) {
                for (int i = 0; i < pending.length(); i++) {
                    JSONObject act = pending.optJSONObject(i);
                    if (act != null) {
                        overlayActionOnSnapshot(
                            snapshot,
                            act.optString("actionId", ""),
                            act.optString("doseKey", ""),
                            act.optString("date", ""),
                            act.optLong("snoozeUntil", 0L),
                            act.optBoolean("afterOneHourSnooze", false),
                            act.optString("recordedAt", "")
                        );
                    }
                }
            }
            getPrefs(context).edit().putString(KEY_WIDGET_SNAPSHOT, snapshot.toString()).apply();
        } catch (Exception ignored) {}

        updateAllWidgets(context);
        scheduleNextWidgetRefresh(context);
    }

    public static synchronized void applyNotificationActionToSnapshot(
        Context context,
        String actionId,
        JSONObject alarm,
        long snoozeUntil,
        boolean afterOneHourSnooze,
        String recordedAt
    ) {
        if (alarm == null || actionId == null || actionId.isEmpty()) return;
        String raw = getPrefs(context).getString(KEY_WIDGET_SNAPSHOT, null);
        if (raw == null || raw.isEmpty()) {
            updateAllWidgets(context);
            return;
        }
        try {
            JSONObject snapshot = new JSONObject(raw);
            String doseKey = alarm.optString("doseKey", "");
            String date = alarm.optString("date", "");
            if (overlayActionOnSnapshot(
                snapshot,
                actionId,
                doseKey,
                date,
                snoozeUntil,
                afterOneHourSnooze,
                recordedAt
            )) {
                getPrefs(context).edit().putString(KEY_WIDGET_SNAPSHOT, snapshot.toString()).apply();
            }
        } catch (Exception ignored) {}

        updateAllWidgets(context);
        scheduleNextWidgetRefresh(context);
    }

    private static boolean overlayActionOnSnapshot(
        JSONObject snapshot,
        String actionId,
        String doseKey,
        String date,
        long snoozeUntil,
        boolean afterOneHourSnooze,
        String recordedAt
    ) {
        if (snapshot == null || doseKey == null || doseKey.isEmpty()) return false;
        JSONObject days = snapshot.optJSONObject("days");
        if (days == null) return false;

        if (date != null && !date.isEmpty() && days.has(date)) {
            if (updateDoseInDayArray(
                days.optJSONArray(date),
                actionId,
                doseKey,
                snoozeUntil,
                afterOneHourSnooze,
                recordedAt
            )) {
                return true;
            }
        }

        // Fallback search across all days in snapshot
        java.util.Iterator<String> keys = days.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (updateDoseInDayArray(
                days.optJSONArray(key),
                actionId,
                doseKey,
                snoozeUntil,
                afterOneHourSnooze,
                recordedAt
            )) {
                return true;
            }
        }
        return false;
    }

    private static boolean updateDoseInDayArray(
        JSONArray dayArr,
        String actionId,
        String doseKey,
        long snoozeUntil,
        boolean afterOneHourSnooze,
        String recordedAt
    ) {
        if (dayArr == null) return false;
        for (int i = 0; i < dayArr.length(); i++) {
            JSONObject item = dayArr.optJSONObject(i);
            if (item == null || !doseKey.equals(item.optString("doseKey", ""))) continue;

            try {
                if ("taken".equals(actionId)) {
                    item.put("status", "taken");
                    item.put("recordedAt", recordedAt != null ? recordedAt : "");
                    item.remove("snoozeUntil");
                } else if ("skip".equals(actionId)) {
                    item.put("status", "skipped");
                    item.put("recordedAt", recordedAt != null ? recordedAt : "");
                    item.remove("snoozeUntil");
                } else if ("snooze_10".equals(actionId) || "snooze_60".equals(actionId)) {
                    item.put("snoozeUntil", snoozeUntil);
                    item.put("afterOneHourSnooze", afterOneHourSnooze);
                }
            } catch (Exception ignored) {}
            return true;
        }
        return false;
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (mgr == null) return;
        ComponentName cn = new ComponentName(context, TabletkyWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids == null || ids.length == 0) return;

        for (int widgetId : ids) {
            Bundle options = mgr.getAppWidgetOptions(widgetId);
            renderWidget(context, mgr, widgetId, options);
        }
    }

    public static void renderWidget(
        Context context,
        AppWidgetManager mgr,
        int widgetId,
        Bundle options
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_daily);

        int minWidth = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
        int minHeight = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;

        int maxChips = 3;
        if (minWidth > 0 && minWidth < 235) {
            maxChips = 2;
        } else if (minWidth >= 360) {
            maxChips = 4;
        }
        boolean showSchedule = minHeight == 0 || minHeight >= 175;
        boolean showFooter = minHeight == 0 || minHeight >= 215;

        long nowMs = System.currentTimeMillis();
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowMs);
        int nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        String todayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(nowMs));

        JSONObject snapshot = loadSnapshot(context);
        String language = snapshot != null ? snapshot.optString("language", "uk") : "uk";
        boolean isEn = "en".equals(language);
        String headerDate = formatWidgetDate(cal, isEn);

        boolean multipleProfiles = snapshot != null && snapshot.optBoolean("multipleProfiles", false);
        boolean hideMedName = snapshot != null && snapshot.optBoolean("hideMedName", false);
        float fontScale = clampFontScale(snapshot != null ? snapshot.optDouble("widgetFontScale", 1.0) : 1.0);
        String melody = snapshot != null ? snapshot.optString("melody", "bell") : "bell";
        boolean soundEnabled = snapshot == null || snapshot.optBoolean("soundEnabled", true);
        boolean vibrationEnabled = snapshot == null || snapshot.optBoolean("vibrationEnabled", true);

        List<DoseEntry> todayDoses = new ArrayList<>();
        if (snapshot != null) {
            JSONObject days = snapshot.optJSONObject("days");
            JSONArray dayArr = days != null ? days.optJSONArray(todayKey) : null;
            if (dayArr != null) {
                for (int i = 0; i < dayArr.length(); i++) {
                    JSONObject obj = dayArr.optJSONObject(i);
                    if (obj != null) {
                        todayDoses.add(DoseEntry.fromJson(obj, cal, nowMs, nowMinutes, isEn));
                    }
                }
            }
        }

        int total = todayDoses.size();
        int takenCount = 0;
        int pendingCount = 0;
        for (DoseEntry d : todayDoses) {
            if ("taken".equals(d.status)) {
                takenCount++;
            } else if ("none".equals(d.status)) {
                pendingCount++;
            }
        }
        int percent = total > 0 ? Math.round((takenCount * 100f) / total) : 0;

        // Static XML labels localized dynamically
        views.setTextViewText(R.id.widget_btn_take_text, isEn ? "Take" : "Прийняти");
        views.setTextViewText(R.id.widget_snooze_label, isEn ? "Snooze for:" : "Відкласти на:");
        views.setTextViewText(R.id.widget_btn_snooze_10_text, isEn ? "10 min" : "10 хв");
        views.setTextViewText(R.id.widget_btn_snooze_60_text, isEn ? "1 hr" : "1 год");
        views.setTextViewText(R.id.widget_schedule_heading, isEn ? "Today's schedule" : "Розклад на сьогодні");

        // Header
        views.setTextViewText(R.id.widget_title, isEn ? "Tabletky" : "Таблетки");
        views.setTextViewText(
            R.id.widget_today_count,
            isEn ? ("Today: " + takenCount + " of " + total) : ("Сьогодні: " + takenCount + " з " + total)
        );
        views.setTextViewText(R.id.widget_progress_percent, percent + "%");
        views.setTextViewText(R.id.widget_date_text, headerDate);
        views.setImageViewBitmap(
            R.id.widget_progress_ring,
            drawProgressRingBitmap(context, percent, takenCount > 0)
        );

        // Pick Next Hero Dose
        DoseEntry hero = pickHeroDose(todayDoses);

        if (hero != null) {
            views.setTextViewText(R.id.widget_next_label, isEn ? "Next dose:" : "Наступний прийом:");
            views.setInt(
                R.id.widget_hero_card,
                "setBackgroundResource",
                hero.isDueNow ? R.drawable.bg_widget_hero_card_due : R.drawable.bg_widget_hero_card
            );
            views.setImageViewResource(R.id.widget_hero_icon, R.drawable.ic_widget_pill);
            views.setTextViewText(R.id.widget_hero_time, hero.scheduledTime);

            if (hero.isActivelySnoozed) {
                views.setViewVisibility(R.id.widget_hero_badge, View.VISIBLE);
                views.setTextViewText(
                    R.id.widget_hero_badge,
                    (isEn ? "Until " : "До ") + formatTimeHHMM(hero.snoozeUntil)
                );
                views.setTextColor(R.id.widget_hero_badge, Color.parseColor("#0D7A72"));
            } else if (hero.isDueNow) {
                views.setViewVisibility(R.id.widget_hero_badge, View.VISIBLE);
                views.setTextViewText(R.id.widget_hero_badge, isEn ? "Now" : "Зараз");
                views.setTextColor(R.id.widget_hero_badge, Color.parseColor("#16A34A"));
            } else if (hero.isOverdue) {
                views.setViewVisibility(R.id.widget_hero_badge, View.VISIBLE);
                views.setTextViewText(R.id.widget_hero_badge, isEn ? "Overdue" : "Прострочено");
                views.setTextColor(R.id.widget_hero_badge, Color.parseColor("#B45309"));
            } else {
                views.setViewVisibility(R.id.widget_hero_badge, View.GONE);
            }

            views.setTextViewText(
                R.id.widget_hero_name,
                hideMedName ? (isEn ? "Time to take medication" : "Час прийому ліків") : hero.medName
            );

            StringBuilder details = new StringBuilder();
            if (!hero.dosageText.isEmpty()) {
                details.append(hero.dosageText);
            }
            if (!hero.mealPart.isEmpty()) {
                if (details.length() > 0) details.append(" · ");
                details.append(hero.mealPart);
            }
            if (multipleProfiles && !hero.profileName.isEmpty()) {
                if (details.length() > 0) details.append(" · ");
                details.append(hero.profileName);
            }
            views.setTextViewText(
                R.id.widget_hero_details,
                details.length() > 0
                    ? details.toString()
                    : (isEn ? "Scheduled dose" : "Запланований прийом")
            );

            views.setViewVisibility(R.id.widget_hero_actions, View.VISIBLE);

            JSONObject actionAlarm = buildActionAlarm(
                hero,
                todayKey,
                melody,
                soundEnabled,
                vibrationEnabled,
                hideMedName,
                language
            );
            views.setOnClickPendingIntent(
                R.id.widget_btn_take,
                buildDoseActionPendingIntent(context, "taken", hero.doseKey, actionAlarm)
            );
            views.setOnClickPendingIntent(
                R.id.widget_btn_snooze_10,
                buildDoseActionPendingIntent(context, "snooze_10", hero.doseKey, actionAlarm)
            );
            views.setOnClickPendingIntent(
                R.id.widget_btn_snooze_60,
                buildDoseActionPendingIntent(context, "snooze_60", hero.doseKey, actionAlarm)
            );
        } else {
            views.setTextViewText(R.id.widget_next_label, isEn ? "Next dose:" : "Наступний прийом:");
            views.setInt(R.id.widget_hero_card, "setBackgroundResource", R.drawable.bg_widget_hero_card);
            views.setViewVisibility(R.id.widget_hero_badge, View.GONE);
            views.setViewVisibility(R.id.widget_hero_actions, View.GONE);

            if (total > 0 && takenCount == total) {
                views.setImageViewResource(R.id.widget_hero_icon, R.drawable.ic_widget_check);
                views.setTextViewText(R.id.widget_hero_time, isEn ? "Done" : "Готово");
                views.setTextViewText(
                    R.id.widget_hero_name,
                    isEn ? "All medications taken today" : "Усі ліки на сьогодні прийнято"
                );
                views.setTextViewText(
                    R.id.widget_hero_details,
                    isEn
                        ? "Next doses will appear on schedule"
                        : "Наступні прийоми зʼявляться за розкладом"
                );
            } else if (total > 0) {
                views.setImageViewResource(R.id.widget_hero_icon, R.drawable.ic_widget_check);
                views.setTextViewText(R.id.widget_hero_time, isEn ? "Finished" : "Завершено");
                views.setTextViewText(
                    R.id.widget_hero_name,
                    isEn ? "No more doses left today" : "На сьогодні прийомів більше немає"
                );
                views.setTextViewText(
                    R.id.widget_hero_details,
                    isEn
                        ? "Tap to open schedule in app"
                        : "Натисніть, щоб відкрити розклад у додатку"
                );
            } else {
                views.setImageViewResource(R.id.widget_hero_icon, R.drawable.ic_widget_pill);
                views.setTextViewText(R.id.widget_hero_time, "—:—");
                views.setTextViewText(
                    R.id.widget_hero_name,
                    isEn ? "No doses scheduled today" : "На сьогодні прийомів не заплановано"
                );
                views.setTextViewText(
                    R.id.widget_hero_details,
                    isEn
                        ? "Tap to add medications in app"
                        : "Натисніть, щоб додати ліки в додатку"
                );
            }
        }

        // Today's Schedule Strip: show ONLY the last "taken" dose + pending doses (hide earlier taken & all skipped)
        List<DoseEntry> scheduleChips = buildVisibleScheduleChips(todayDoses, maxChips);
        if (!showSchedule || scheduleChips.isEmpty()) {
            views.setViewVisibility(R.id.widget_schedule_section, View.GONE);
        } else {
            views.setViewVisibility(R.id.widget_schedule_section, View.VISIBLE);
            for (int i = 0; i < CHIP_IDS.length; i++) {
                if (i < scheduleChips.size()) {
                    DoseEntry chip = scheduleChips.get(i);
                    views.setViewVisibility(CHIP_IDS[i], View.VISIBLE);
                    String labelName = hideMedName ? (isEn ? "Medication" : "Ліки") : chip.medName;
                    views.setTextViewText(CHIP_TIME_IDS[i], chip.scheduledTime);
                    views.setTextViewText(CHIP_TITLE_IDS[i], labelName);

                    if ("taken".equals(chip.status)) {
                        views.setInt(CHIP_IDS[i], "setBackgroundResource", R.drawable.bg_widget_chip_taken);
                        views.setTextColor(CHIP_TIME_IDS[i], Color.parseColor("#15803D"));
                        views.setImageViewResource(CHIP_ICON_IDS[i], R.drawable.ic_widget_check);
                        views.setTextViewText(CHIP_STATUS_IDS[i], isEn ? "Taken" : "Прийнято");
                        views.setTextColor(CHIP_STATUS_IDS[i], Color.parseColor("#15803D"));
                    } else if (chip.isDueNow) {
                        views.setInt(CHIP_IDS[i], "setBackgroundResource", R.drawable.bg_widget_chip_active);
                        views.setTextColor(CHIP_TIME_IDS[i], Color.parseColor("#0D7A72"));
                        views.setImageViewResource(CHIP_ICON_IDS[i], R.drawable.ic_widget_pill);
                        views.setTextViewText(CHIP_STATUS_IDS[i], isEn ? "Now" : "Зараз");
                        views.setTextColor(CHIP_STATUS_IDS[i], Color.parseColor("#0D7A72"));
                    } else if (chip.isActivelySnoozed) {
                        views.setInt(CHIP_IDS[i], "setBackgroundResource", R.drawable.bg_widget_chip_default);
                        views.setTextColor(CHIP_TIME_IDS[i], Color.parseColor("#0D7A72"));
                        views.setImageViewResource(CHIP_ICON_IDS[i], R.drawable.ic_widget_clock);
                        views.setTextViewText(
                            CHIP_STATUS_IDS[i],
                            (isEn ? "At " : "О ") + formatTimeHHMM(chip.snoozeUntil)
                        );
                        views.setTextColor(CHIP_STATUS_IDS[i], Color.parseColor("#0D7A72"));
                    } else if (chip.isOverdue) {
                        views.setInt(CHIP_IDS[i], "setBackgroundResource", R.drawable.bg_widget_chip_default);
                        views.setTextColor(CHIP_TIME_IDS[i], Color.parseColor("#B45309"));
                        views.setImageViewResource(CHIP_ICON_IDS[i], R.drawable.ic_widget_alert);
                        views.setTextViewText(CHIP_STATUS_IDS[i], isEn ? "Overdue" : "Очікує");
                        views.setTextColor(CHIP_STATUS_IDS[i], Color.parseColor("#B45309"));
                    } else {
                        views.setInt(CHIP_IDS[i], "setBackgroundResource", R.drawable.bg_widget_chip_default);
                        views.setTextColor(CHIP_TIME_IDS[i], Color.parseColor("#0F172A"));
                        views.setImageViewResource(CHIP_ICON_IDS[i], R.drawable.ic_widget_clock);
                        views.setTextViewText(CHIP_STATUS_IDS[i], isEn ? "Scheduled" : "Заплановано");
                        views.setTextColor(CHIP_STATUS_IDS[i], Color.parseColor("#64748B"));
                    }
                } else {
                    views.setViewVisibility(CHIP_IDS[i], View.GONE);
                }
            }
        }

        // Footer
        if (!showFooter) {
            views.setViewVisibility(R.id.widget_footer_divider, View.GONE);
            views.setViewVisibility(R.id.widget_footer, View.GONE);
        } else {
            views.setViewVisibility(R.id.widget_footer_divider, View.VISIBLE);
            views.setViewVisibility(R.id.widget_footer, View.VISIBLE);

            if (pendingCount > 0) {
                views.setTextViewText(
                    R.id.widget_footer_left,
                    (isEn ? "Remaining: " : "Залишилось: ") + formatDoseCount(pendingCount, isEn)
                );
            } else {
                views.setTextViewText(
                    R.id.widget_footer_left,
                    isEn ? "Tabletky · Open schedule" : "Таблетки · Відкрити розклад"
                );
            }

            if (hero != null) {
                if (hero.isDueNow) {
                    views.setTextViewText(
                        R.id.widget_footer_right,
                        isEn ? "Reminder now" : "Нагадування зараз"
                    );
                    views.setTextColor(R.id.widget_footer_right, Color.parseColor("#16A34A"));
                } else if (hero.isOverdue) {
                    views.setTextViewText(
                        R.id.widget_footer_right,
                        isEn ? "Needs confirmation" : "Очікує відмітки"
                    );
                    views.setTextColor(R.id.widget_footer_right, Color.parseColor("#B45309"));
                } else {
                    long targetMs = hero.isActivelySnoozed ? hero.snoozeUntil : hero.scheduledAtMs;
                    long diffMins = Math.max(1L, Math.round((targetMs - nowMs) / 60_000.0));
                    views.setTextViewText(
                        R.id.widget_footer_right,
                        (isEn ? "Next reminder " : "Наступне нагадування ") + formatRelative(diffMins, isEn)
                    );
                    views.setTextColor(R.id.widget_footer_right, Color.parseColor("#0D7A72"));
                }
            } else if (total > 0) {
                views.setTextViewText(
                    R.id.widget_footer_right,
                    isEn ? "All done" : "Усе виконано"
                );
                views.setTextColor(R.id.widget_footer_right, Color.parseColor("#16A34A"));
            } else {
                views.setTextViewText(
                    R.id.widget_footer_right,
                    isEn ? "Open →" : "Відкрити →"
                );
                views.setTextColor(R.id.widget_footer_right, Color.parseColor("#0D7A72"));
            }
        }

        // Apply user font size preference across all widget text views
        applyWidgetFontScale(views, fontScale);

        // Open app when tapping anywhere outside interactive action buttons
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPendingIntent = PendingIntent.getActivity(
            context,
            widgetId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPendingIntent);

        mgr.updateAppWidget(widgetId, views);
    }

    private static float clampFontScale(double raw) {
        if (Double.isNaN(raw) || raw <= 0.0) return 1.0f;
        return Math.max(0.85f, Math.min(1.25f, (float) raw));
    }

    private static void applyWidgetFontScale(RemoteViews views, float scale) {
        views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, 16f * scale);
        views.setTextViewTextSize(R.id.widget_today_count, TypedValue.COMPLEX_UNIT_SP, 11f * scale);
        views.setTextViewTextSize(R.id.widget_progress_percent, TypedValue.COMPLEX_UNIT_SP, 16f * scale);
        views.setTextViewTextSize(R.id.widget_date_text, TypedValue.COMPLEX_UNIT_SP, 10.5f * scale);
        views.setTextViewTextSize(R.id.widget_next_label, TypedValue.COMPLEX_UNIT_SP, 13f * scale);
        views.setTextViewTextSize(R.id.widget_hero_time, TypedValue.COMPLEX_UNIT_SP, 22f * scale);
        views.setTextViewTextSize(R.id.widget_hero_badge, TypedValue.COMPLEX_UNIT_SP, 10f * scale);
        views.setTextViewTextSize(R.id.widget_hero_name, TypedValue.COMPLEX_UNIT_SP, 14.5f * scale);
        views.setTextViewTextSize(R.id.widget_hero_details, TypedValue.COMPLEX_UNIT_SP, 11.5f * scale);
        views.setTextViewTextSize(R.id.widget_btn_take_text, TypedValue.COMPLEX_UNIT_SP, 12.5f * scale);
        views.setTextViewTextSize(R.id.widget_snooze_label, TypedValue.COMPLEX_UNIT_SP, 9.5f * scale);
        views.setTextViewTextSize(R.id.widget_btn_snooze_10_text, TypedValue.COMPLEX_UNIT_SP, 11f * scale);
        views.setTextViewTextSize(R.id.widget_btn_snooze_60_text, TypedValue.COMPLEX_UNIT_SP, 11f * scale);
        views.setTextViewTextSize(R.id.widget_schedule_heading, TypedValue.COMPLEX_UNIT_SP, 12.5f * scale);

        for (int i = 0; i < CHIP_IDS.length; i++) {
            views.setTextViewTextSize(CHIP_TIME_IDS[i], TypedValue.COMPLEX_UNIT_SP, 11.5f * scale);
            views.setTextViewTextSize(CHIP_TITLE_IDS[i], TypedValue.COMPLEX_UNIT_SP, 10.5f * scale);
            views.setTextViewTextSize(CHIP_STATUS_IDS[i], TypedValue.COMPLEX_UNIT_SP, 9.5f * scale);
        }

        views.setTextViewTextSize(R.id.widget_footer_left, TypedValue.COMPLEX_UNIT_SP, 11f * scale);
        views.setTextViewTextSize(R.id.widget_footer_right, TypedValue.COMPLEX_UNIT_SP, 11f * scale);
    }

    public static void scheduleNextWidgetRefresh(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (mgr == null) return;
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, TabletkyWidgetProvider.class));
        if (ids == null || ids.length == 0) return;

        long nowMs = System.currentTimeMillis();
        Calendar nextMidnight = Calendar.getInstance();
        nextMidnight.setTimeInMillis(nowMs);
        nextMidnight.add(Calendar.DAY_OF_YEAR, 1);
        nextMidnight.set(Calendar.HOUR_OF_DAY, 0);
        nextMidnight.set(Calendar.MINUTE, 0);
        nextMidnight.set(Calendar.SECOND, 5);
        nextMidnight.set(Calendar.MILLISECOND, 0);

        long earliestTrigger = nextMidnight.getTimeInMillis();

        JSONObject snapshot = loadSnapshot(context);
        if (snapshot != null) {
            Calendar cal = Calendar.getInstance();
            cal.setTimeInMillis(nowMs);
            int nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
            String todayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(nowMs));
            JSONObject days = snapshot.optJSONObject("days");
            JSONArray dayArr = days != null ? days.optJSONArray(todayKey) : null;
            if (dayArr != null && dayArr.length() > 0) {
                boolean isEn = "en".equals(snapshot.optString("language", "uk"));
                boolean hasPending = false;
                for (int i = 0; i < dayArr.length(); i++) {
                    JSONObject obj = dayArr.optJSONObject(i);
                    if (obj == null) continue;
                    DoseEntry d = DoseEntry.fromJson(obj, cal, nowMs, nowMinutes, isEn);
                    if (!"none".equals(d.status)) continue;
                    hasPending = true;

                    if (d.isActivelySnoozed && d.snoozeUntil > nowMs) {
                        earliestTrigger = Math.min(earliestTrigger, d.snoozeUntil + 1000L);
                    } else {
                        long dueStart = d.scheduledAtMs - 5 * 60_000L;
                        long overdueStart = d.scheduledAtMs + 31 * 60_000L;
                        if (dueStart > nowMs) {
                            earliestTrigger = Math.min(earliestTrigger, dueStart);
                        } else if (overdueStart > nowMs) {
                            earliestTrigger = Math.min(earliestTrigger, overdueStart);
                        }
                    }
                }
                if (hasPending) {
                    earliestTrigger = Math.min(earliestTrigger, nowMs + 5 * 60_000L);
                }
            }
        }

        if (earliestTrigger < nowMs + 15_000L) {
            earliestTrigger = nowMs + 15_000L;
        }

        Intent intent = new Intent(context, TabletkyWidgetProvider.class);
        intent.setAction(ACTION_WIDGET_REFRESH);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            WIDGET_REFRESH_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC, earliestTrigger, pi);
            } else {
                am.set(AlarmManager.RTC, earliestTrigger, pi);
            }
        }
    }

    private static JSONObject loadSnapshot(Context context) {
        String raw = getPrefs(context).getString(KEY_WIDGET_SNAPSHOT, null);
        if (raw == null || raw.isEmpty()) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static DoseEntry pickHeroDose(List<DoseEntry> doses) {
        DoseEntry bestDue = null;
        DoseEntry bestOverdue = null;
        DoseEntry bestFuture = null;

        for (DoseEntry d : doses) {
            if (!"none".equals(d.status)) continue;
            if (d.isDueNow) {
                if (bestDue == null) bestDue = d;
            } else if (d.isOverdue) {
                if (bestOverdue == null) bestOverdue = d;
            } else {
                long target = d.isActivelySnoozed ? d.snoozeUntil : d.scheduledAtMs;
                long bestTarget = bestFuture == null
                    ? Long.MAX_VALUE
                    : (bestFuture.isActivelySnoozed ? bestFuture.snoozeUntil : bestFuture.scheduledAtMs);
                if (target < bestTarget) {
                    bestFuture = d;
                }
            }
        }

        if (bestDue != null) return bestDue;
        if (bestOverdue != null) return bestOverdue;
        return bestFuture;
    }

    /**
     * Rule: in "Розклад на сьогодні", show ONLY the last "taken" dose + pending ("none") doses.
     * Earlier "taken" doses and all "skipped" doses are hidden.
     */
    private static List<DoseEntry> buildVisibleScheduleChips(List<DoseEntry> doses, int maxChips) {
        int lastTakenIndex = -1;
        for (int i = 0; i < doses.size(); i++) {
            if ("taken".equals(doses.get(i).status)) {
                lastTakenIndex = i;
            }
        }

        List<DoseEntry> filtered = new ArrayList<>();
        for (int i = 0; i < doses.size(); i++) {
            DoseEntry d = doses.get(i);
            if ("taken".equals(d.status)) {
                if (i == lastTakenIndex) {
                    filtered.add(d);
                }
            } else if (!"skipped".equals(d.status)) {
                filtered.add(d);
            }
        }

        if (filtered.size() <= maxChips) {
            return filtered;
        }

        // Keep chronological order while ensuring the last taken item (if any) + earliest pending items fit
        List<DoseEntry> trimmed = new ArrayList<>(maxChips);
        boolean hasLastTaken = lastTakenIndex >= 0;
        DoseEntry lastTakenItem = hasLastTaken ? doses.get(lastTakenIndex) : null;

        int remainingSlots = hasLastTaken ? Math.max(0, maxChips - 1) : maxChips;
        for (DoseEntry d : filtered) {
            if (d == lastTakenItem) {
                trimmed.add(d);
            } else if (remainingSlots > 0) {
                trimmed.add(d);
                remainingSlots--;
            }
        }
        return trimmed;
    }

    private static JSONObject buildActionAlarm(
        DoseEntry dose,
        String dateKey,
        String melody,
        boolean soundEnabled,
        boolean vibrationEnabled,
        boolean hideMedName,
        String language
    ) {
        JSONObject alarm = new JSONObject();
        try {
            alarm.put("doseKey", dose.doseKey);
            alarm.put("medicationId", dose.medicationId);
            alarm.put("medName", dose.medName);
            alarm.put("profileName", dose.profileName);
            alarm.put("dosageText", dose.dosageText);
            alarm.put("mealPart", dose.mealPart.isEmpty() ? "" : " · " + dose.mealPart);
            alarm.put("date", dateKey);
            alarm.put("scheduledTime", dose.nominalTime);
            alarm.put("melody", melody);
            alarm.put("soundEnabled", soundEnabled);
            alarm.put("vibrationEnabled", vibrationEnabled);
            alarm.put("afterOneHourSnooze", dose.afterOneHourSnooze);
            alarm.put("hideMedName", hideMedName);
            alarm.put("language", "en".equals(language) ? "en" : "uk");
            alarm.put("isTest", false);
        } catch (Exception ignored) {}
        return alarm;
    }

    private static PendingIntent buildDoseActionPendingIntent(
        Context context,
        String actionId,
        String doseKey,
        JSONObject alarm
    ) {
        Intent intent = new Intent(context, TabletkyWidgetProvider.class);
        intent.setAction(ACTION_WIDGET_DOSE_ACTION);
        intent.putExtra(TabletkyAlarmHelper.EXTRA_ACTION_ID, actionId);
        intent.putExtra(TabletkyAlarmHelper.EXTRA_ALARM_JSON, alarm.toString());

        int reqCode = ("widget:" + actionId + ":" + doseKey).hashCode();
        return PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static Bitmap drawProgressRingBitmap(Context context, int percent, boolean hasTaken) {
        float density = context.getResources().getDisplayMetrics().density;
        int sizePx = Math.max(72, Math.round(38f * density));
        Bitmap bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);

        float cx = sizePx / 2f;
        float cy = sizePx / 2f;
        float strokeWidth = Math.max(6f, sizePx * 0.135f);
        float radius = (sizePx - strokeWidth) / 2f - 2f;
        RectF oval = new RectF(cx - radius, cy - radius, cx + radius, cy + radius);

        // Soft center fill
        Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setStyle(Paint.Style.FILL);
        fillPaint.setColor(Color.parseColor("#E6F4F2"));
        canvas.drawCircle(cx, cy, radius - strokeWidth * 0.6f, fillPaint);

        // Track ring
        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(strokeWidth);
        trackPaint.setColor(Color.parseColor("#D6E7E4"));
        canvas.drawOval(oval, trackPaint);

        // Progress arc in brand emerald -> teal
        if (percent > 0) {
            Paint progPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            progPaint.setStyle(Paint.Style.STROKE);
            progPaint.setStrokeWidth(strokeWidth);
            progPaint.setStrokeCap(Paint.Cap.ROUND);
            SweepGradient gradient = new SweepGradient(
                cx,
                cy,
                new int[] {
                    Color.parseColor("#16A34A"),
                    Color.parseColor("#0D7A72"),
                    Color.parseColor("#16A34A"),
                },
                new float[] { 0f, 0.55f, 1f }
            );
            progPaint.setShader(gradient);
            float sweep = Math.min(360f, Math.max(8f, (percent / 100f) * 360f));
            canvas.save();
            canvas.rotate(-90f, cx, cy);
            canvas.drawArc(oval, 0f, sweep, false, progPaint);
            canvas.restore();
        }

        // Center checkmark or subtle dot
        if (hasTaken) {
            Paint checkPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            checkPaint.setStyle(Paint.Style.STROKE);
            checkPaint.setStrokeWidth(Math.max(4f, sizePx * 0.085f));
            checkPaint.setStrokeCap(Paint.Cap.ROUND);
            checkPaint.setStrokeJoin(Paint.Join.ROUND);
            checkPaint.setColor(Color.parseColor("#0D7A72"));

            Path path = new Path();
            path.moveTo(cx - sizePx * 0.14f, cy + sizePx * 0.01f);
            path.lineTo(cx - sizePx * 0.03f, cy + sizePx * 0.12f);
            path.lineTo(cx + sizePx * 0.16f, cy - sizePx * 0.10f);
            canvas.drawPath(path, checkPaint);
        } else {
            Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            dotPaint.setStyle(Paint.Style.FILL);
            dotPaint.setColor(Color.parseColor("#0D7A72"));
            canvas.drawCircle(cx, cy, Math.max(4f, sizePx * 0.07f), dotPaint);
        }

        return bmp;
    }

    private static String formatWidgetDate(Calendar cal, boolean isEn) {
        int dow = cal.get(Calendar.DAY_OF_WEEK);
        int dom = cal.get(Calendar.DAY_OF_MONTH);
        int month = cal.get(Calendar.MONTH);
        if (isEn) {
            String weekday = (dow >= 1 && dow < EN_WEEKDAYS.length) ? EN_WEEKDAYS[dow] : "";
            String monthName = (month >= 0 && month < EN_MONTHS.length) ? EN_MONTHS[month] : "";
            return weekday + ", " + monthName + " " + dom;
        }
        String weekday = (dow >= 1 && dow < UK_WEEKDAYS.length) ? UK_WEEKDAYS[dow] : "";
        String monthName = (month >= 0 && month < UK_MONTHS_GENITIVE.length)
            ? UK_MONTHS_GENITIVE[month]
            : "";
        return weekday + ", " + dom + " " + monthName;
    }

    private static String formatTimeHHMM(long timestampMs) {
        return new SimpleDateFormat("HH:mm", Locale.US).format(new Date(timestampMs));
    }

    private static String formatDoseCount(int count, boolean isEn) {
        if (isEn) {
            return count + " " + (count == 1 ? "dose" : "doses");
        }
        int abs = Math.abs(count) % 100;
        int last = abs % 10;
        String word;
        if (abs > 10 && abs < 20) word = "прийомів";
        else if (last == 1) word = "прийом";
        else if (last > 1 && last < 5) word = "прийоми";
        else word = "прийомів";
        return count + " " + word;
    }

    private static String formatRelative(long totalMins, boolean isEn) {
        if (isEn) {
            if (totalMins <= 0) return "now";
            long hours = totalMins / 60;
            long mins = totalMins % 60;
            if (hours == 0) return "in " + mins + " min";
            if (mins == 0) return "in " + hours + " hr";
            return "in " + hours + " hr " + mins + " min";
        }
        if (totalMins <= 0) return "зараз";
        long hours = totalMins / 60;
        long mins = totalMins % 60;
        if (hours == 0) return "за " + mins + " хв";
        if (mins == 0) return "за " + hours + " год";
        return "за " + hours + " год " + mins + " хв";
    }

    private static final class DoseEntry {
        final String doseKey;
        final String medicationId;
        final String medName;
        final String profileName;
        final String dosageText;
        final String mealPart;
        final String scheduledTime;
        final String nominalTime;
        final String status;
        final long snoozeUntil;
        final boolean afterOneHourSnooze;
        final long scheduledAtMs;
        final boolean isActivelySnoozed;
        final boolean isDueNow;
        final boolean isOverdue;

        private DoseEntry(
            String doseKey,
            String medicationId,
            String medName,
            String profileName,
            String dosageText,
            String mealPart,
            String scheduledTime,
            String nominalTime,
            String status,
            long snoozeUntil,
            boolean afterOneHourSnooze,
            long scheduledAtMs,
            boolean isActivelySnoozed,
            boolean isDueNow,
            boolean isOverdue
        ) {
            this.doseKey = doseKey;
            this.medicationId = medicationId;
            this.medName = medName;
            this.profileName = profileName;
            this.dosageText = dosageText;
            this.mealPart = mealPart;
            this.scheduledTime = scheduledTime;
            this.nominalTime = nominalTime;
            this.status = status;
            this.snoozeUntil = snoozeUntil;
            this.afterOneHourSnooze = afterOneHourSnooze;
            this.scheduledAtMs = scheduledAtMs;
            this.isActivelySnoozed = isActivelySnoozed;
            this.isDueNow = isDueNow;
            this.isOverdue = isOverdue;
        }

        static DoseEntry fromJson(
            JSONObject obj,
            Calendar dayCal,
            long nowMs,
            int nowMinutes,
            boolean isEn
        ) {
            String doseKey = obj.optString("doseKey", "");
            String medicationId = obj.optString("medicationId", "");
            String medName = obj.optString("medName", isEn ? "Medication" : "Ліки");
            String profileName = obj.optString("profileName", "");
            String dosageText = obj.optString("dosageText", "");
            String mealPart = obj.optString("mealPart", "");
            String scheduledTime = obj.optString("scheduledTime", "09:00");
            String nominalTime = obj.optString("nominalTime", scheduledTime);
            String status = obj.optString("status", "none");
            long snoozeUntil = obj.optLong("snoozeUntil", 0L);
            boolean afterOneHourSnooze = obj.optBoolean("afterOneHourSnooze", false);

            int schedMinutes = parseHHMM(scheduledTime);
            Calendar slotCal = (Calendar) dayCal.clone();
            slotCal.set(Calendar.HOUR_OF_DAY, schedMinutes / 60);
            slotCal.set(Calendar.MINUTE, schedMinutes % 60);
            slotCal.set(Calendar.SECOND, 0);
            slotCal.set(Calendar.MILLISECOND, 0);
            long scheduledAtMs = slotCal.getTimeInMillis();

            boolean isPending = "none".equals(status);
            boolean isActivelySnoozed = isPending && snoozeUntil > nowMs;
            boolean isSnoozeDue = isPending && snoozeUntil > 0L && snoozeUntil <= nowMs;
            boolean isDueNow = isPending && (
                isSnoozeDue
                || (!isActivelySnoozed && nowMinutes >= schedMinutes - 5 && nowMinutes <= schedMinutes + 30)
            );
            boolean isOverdue = isPending && !isActivelySnoozed && !isSnoozeDue && (nowMinutes - schedMinutes > 30);

            return new DoseEntry(
                doseKey,
                medicationId,
                medName,
                profileName,
                dosageText,
                mealPart,
                scheduledTime,
                nominalTime,
                status,
                snoozeUntil,
                afterOneHourSnooze,
                scheduledAtMs,
                isActivelySnoozed,
                isDueNow,
                isOverdue
            );
        }

        private static int parseHHMM(String hhmm) {
            try {
                String[] parts = hhmm.split(":");
                int h = Integer.parseInt(parts[0]);
                int m = Integer.parseInt(parts[1]);
                return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
            } catch (Exception e) {
                return 9 * 60;
            }
        }
    }
}
