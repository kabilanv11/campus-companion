package in.kabilan.campus;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The home-screen widget (design.md, "Home-screen widget", option 1 List). It draws the frame of the
 * app's snapshot that is in force now and sets an alarm for the next one, so it stays right while the
 * app is closed. Present and Absent go to {@link WidgetActions}.
 */
public class CampusWidget extends AppWidgetProvider {

    static final String ACTION_TICK = "in.kabilan.campus.widget.TICK";

    /** Below this height (dp) the widget is the 4x2 size. */
    private static final int COMPACT_BELOW_DP = 200;

    @Override
    public void onEnabled(Context c) {
        WidgetPull.schedule(c);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id);
        scheduleNext(c);
        WidgetPull.schedule(c);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        render(c, m, id);
    }

    @Override
    public void onDisabled(Context c) {
        WidgetPull.cancel(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) am.cancel(tickIntent(c));
    }

    /** Redraws every placed widget and sets the next alarm. */
    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, CampusWidget.class));
        for (int id : ids) render(c, m, id);
        if (ids.length > 0) scheduleNext(c);
    }

    private static PendingIntent tickIntent(Context c) {
        Intent i = new Intent(c, WidgetActions.class).setAction(ACTION_TICK);
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void scheduleNext(Context c) {
        JSONObject snap = WidgetStore.snapshot(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (snap == null || am == null) return;
        long now = System.currentTimeMillis();
        long next = snap.optLong("until", 0);
        JSONArray frames = snap.optJSONArray("frames");
        if (frames != null) {
            for (int i = 0; i < frames.length(); i++) {
                long at = frames.optJSONObject(i).optLong("at");
                if (at > now && at < next) next = at;
            }
        }
        if (next <= now) return;
        am.setAndAllowWhileIdle(AlarmManager.RTC, next + 1000, tickIntent(c));
    }

    private static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent markIntent(Context c, String id, String status) {
        Intent i = new Intent(c, WidgetActions.class)
            .setAction(WidgetActions.ACTION_MARK)
            .setData(Uri.parse("campus://mark/" + Uri.encode(id) + "/" + status))
            .putExtra("id", id)
            .putExtra("status", status);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static JSONObject frameAt(JSONObject snap, long now) {
        JSONArray frames = snap.optJSONArray("frames");
        JSONObject pick = null;
        if (frames == null) return null;
        for (int i = 0; i < frames.length(); i++) {
            JSONObject f = frames.optJSONObject(i);
            if (f != null && f.optLong("at") <= now) pick = f;
        }
        return pick;
    }

    static void render(Context c, AppWidgetManager m, int widgetId) {
        String pkg = c.getPackageName();
        RemoteViews v = new RemoteViews(pkg, R.layout.widget_root);
        v.removeAllViews(R.id.w_rows);
        v.removeAllViews(R.id.w_needs);
        v.setOnClickPendingIntent(R.id.w_root, openApp(c));

        JSONObject snap = WidgetStore.snapshot(c);
        long now = System.currentTimeMillis();
        JSONObject frame = snap == null || now >= snap.optLong("until", 0) ? null : frameAt(snap, now);
        if (frame == null) {
            v.setViewVisibility(R.id.w_meal, View.GONE);
            v.setViewVisibility(R.id.w_empty, View.VISIBLE);
            v.setTextViewText(R.id.w_empty, snap == null ? "Open Campus once to set up the widget." : "Open Campus to refresh.");
            m.updateAppWidget(widgetId, v);
            return;
        }

        Bundle opts = m.getAppWidgetOptions(widgetId);
        int heightDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (heightDp <= 0) heightDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 282);
        boolean compact = heightDp < COMPACT_BELOW_DP;
        boolean exam = frame.optBoolean("exam");
        WidgetPalette pal = new WidgetPalette(c, snap.optString("theme", "system"));
        pal.background(v, R.id.w_root, R.drawable.widget_bg_light, R.drawable.widget_bg_dark);

        // Rows: class or exam rows, with today's statuses (queued taps win).
        JSONArray all = frame.optJSONArray("rows");
        List<JSONObject> rows = new ArrayList<>();
        List<String> statuses = new ArrayList<>();
        if (all != null) {
            for (int i = 0; i < all.length(); i++) {
                JSONObject r = all.optJSONObject(i);
                if (r == null) continue;
                String id = r.optString("id", "");
                String status = id.isEmpty() ? null : WidgetStore.statusFor(c, snap, id);
                if ("cancelled".equals(status)) continue;
                boolean ended = r.optBoolean("ended");
                if (compact) {
                    if (exam && ended) continue;
                    if (!exam && ended && status != null) continue;
                }
                rows.add(r);
                statuses.add(status);
            }
        }
        if (compact && exam) {
            while (rows.size() > 2) {
                rows.remove(rows.size() - 1);
                statuses.remove(statuses.size() - 1);
            }
        }

        // Needs-you lines: as many as fit while keeping two rows (one at 4x2); the last says how many more.
        JSONArray needs = frame.optJSONArray("needs");
        JSONObject meal = frame.optJSONObject("meal");
        int mealDp = meal == null ? 0 : compact ? 38 : 66;
        int keepRows = Math.min(rows.size(), compact ? 1 : 2);
        int needRoom = Math.max(1, (heightDp - 22 - mealDp - keepRows * 33) / 22);
        int needTotal = needs == null ? 0 : needs.length();
        int needCount = Math.min(needTotal, needRoom);
        boolean needMore = needTotal > needCount;

        // Fit: drop the earliest finished rows first, then the earliest of the rest.
        int roomDp = heightDp - 22 - mealDp - needCount * 22;
        int maxRows = Math.max(1, roomDp / 33);
        while (rows.size() > maxRows) {
            int drop = 0;
            for (int i = 0; i < rows.size(); i++) {
                JSONObject r = rows.get(i);
                if (r.optBoolean("ended") && (exam || statuses.get(i) != null)) {
                    drop = i;
                    break;
                }
            }
            rows.remove(drop);
            statuses.remove(drop);
        }

        JSONObject colors = snap.optJSONObject("colors");
        for (int i = 0; i < rows.size(); i++) {
            JSONObject r = rows.get(i);
            String status = statuses.get(i);
            String id = r.optString("id", "");
            boolean ended = r.optBoolean("ended");
            RemoteViews row = new RemoteViews(pkg, R.layout.widget_row);
            row.setViewVisibility(R.id.row_line, i == 0 ? View.GONE : View.VISIBLE);
            pal.fill(row, R.id.row_line, R.color.w_line);
            pal.text(row, R.id.row_day, R.color.w_ink2);
            pal.text(row, R.id.row_code, R.color.w_ink);
            pal.text(row, R.id.row_room, R.color.w_ink2);
            pal.text(row, R.id.row_quiz, R.color.w_urg);
            pal.text(row, R.id.row_present, R.color.w_ink);
            pal.text(row, R.id.row_absent, R.color.w_ink);
            pal.background(row, R.id.row_quiz, R.drawable.widget_pill_quiz_light, R.drawable.widget_pill_quiz_dark);
            pal.background(row, R.id.row_present, R.drawable.widget_pill_sand_light, R.drawable.widget_pill_sand_dark);
            pal.background(row, R.id.row_absent, R.drawable.widget_pill_sand_light, R.drawable.widget_pill_sand_dark);
            if (exam) {
                row.setViewVisibility(R.id.row_day, View.VISIBLE);
                row.setTextViewText(R.id.row_day, r.optString("day"));
            }
            row.setTextViewText(R.id.row_time, r.optString("time"));
            int timeColor = r.optBoolean("next") ? R.color.w_link : R.color.w_ink2;
            pal.text(row, R.id.row_time, timeColor);
            String course = r.optString("course");
            row.setTextViewText(R.id.row_code, course);
            row.setTextViewText(R.id.row_room, r.optString("room"));
            JSONArray pair = colors == null ? null : colors.optJSONArray(course);
            boolean dotSet = false;
            if (pair != null) {
                try {
                    pal.textRaw(row, R.id.row_dot, Color.parseColor(pair.optString(0)), Color.parseColor(pair.optString(1)));
                    dotSet = true;
                } catch (IllegalArgumentException ignored) {
                    // falls back to the grey dot
                }
            }
            if (!dotSet) pal.text(row, R.id.row_dot, R.color.w_ink3);
            if (r.optBoolean("quiz")) row.setViewVisibility(R.id.row_quiz, View.VISIBLE);

            boolean canMark = !exam && ended && status == null && !id.isEmpty();
            if (canMark) {
                row.setViewVisibility(R.id.row_present, View.VISIBLE);
                row.setViewVisibility(R.id.row_absent, View.VISIBLE);
                row.setOnClickPendingIntent(R.id.row_present, markIntent(c, id, "present"));
                row.setOnClickPendingIntent(R.id.row_absent, markIntent(c, id, "absent"));
            }
            if (ended && (exam || status != null)) row.setFloat(R.id.row, "setAlpha", 0.45f);
            v.addView(R.id.w_rows, row);
        }

        String empty = frame.optString("empty", "");
        boolean showEmpty = rows.isEmpty() && !empty.isEmpty();
        v.setViewVisibility(R.id.w_empty, showEmpty ? View.VISIBLE : View.GONE);
        if (showEmpty) v.setTextViewText(R.id.w_empty, empty);
        pal.text(v, R.id.w_empty, R.color.w_ink2);

        for (int i = 0; i < needCount; i++) {
            JSONObject n = needs.optJSONObject(i);
            if (n == null) continue;
            RemoteViews line = new RemoteViews(pkg, R.layout.widget_need);
            boolean last = needMore && i == needCount - 1;
            line.setTextViewText(R.id.need_text, last ? (needTotal - needCount + 1) + " more in the app" : n.optString("text"));
            line.setTextViewText(R.id.need_value, last ? "" : n.optString("value"));
            pal.text(line, R.id.need_text, R.color.w_urg);
            pal.text(line, R.id.need_value, R.color.w_urg);
            v.addView(R.id.w_needs, line);
        }

        if (meal == null) {
            v.setViewVisibility(R.id.w_meal, View.GONE);
        } else {
            v.setViewVisibility(R.id.w_meal, View.VISIBLE);
            pal.background(v, R.id.w_meal, R.drawable.widget_meal_card_light, R.drawable.widget_meal_card_dark);
            pal.text(v, R.id.w_meal_name, R.color.w_peach_ink);
            pal.text(v, R.id.w_meal_items, R.color.w_meal_items);
            String name = meal.optString("name") + "  " + meal.optString("time");
            String items = meal.isNull("items") ? "" : meal.optString("items");
            if (compact) {
                v.setTextViewText(R.id.w_meal_name, items.isEmpty() ? name : meal.optString("name") + " · " + items);
                v.setViewVisibility(R.id.w_meal_items, View.GONE);
            } else {
                v.setTextViewText(R.id.w_meal_name, name);
                v.setViewVisibility(R.id.w_meal_items, items.isEmpty() ? View.GONE : View.VISIBLE);
                v.setTextViewText(R.id.w_meal_items, items);
            }
        }
        m.updateAppWidget(widgetId, v);
    }
}
