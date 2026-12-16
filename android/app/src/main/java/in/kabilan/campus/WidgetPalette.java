package in.kabilan.campus;

import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.widget.RemoteViews;

/**
 * The widget's colours, in the mode the app is set to (Settings › Appearance). On "system" the
 * widget follows the phone: on Android 12 and later each colour carries its light and dark value and
 * the launcher picks one. On "light" or "dark" every colour and background is fixed to that mode.
 */
final class WidgetPalette {

    /** null follows the phone; otherwise true for dark, false for light. */
    private final Boolean forced;
    private final boolean nightNow;
    private final Context light;
    private final Context dark;

    WidgetPalette(Context c, String theme) {
        this.forced = "dark".equals(theme) ? Boolean.TRUE : "light".equals(theme) ? Boolean.FALSE : null;
        this.nightNow = (c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        this.light = themed(c, false);
        this.dark = themed(c, true);
    }

    private static Context themed(Context c, boolean dark) {
        Configuration conf = new Configuration(c.getResources().getConfiguration());
        conf.uiMode = (conf.uiMode & ~Configuration.UI_MODE_NIGHT_MASK) | (dark ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        return c.createConfigurationContext(conf);
    }

    /** True when the widget is drawn dark right now. */
    boolean isDark() {
        return forced != null ? forced : nightNow;
    }

    /** Text colour from a widget colour resource. */
    void text(RemoteViews v, int id, int colorRes) {
        textRaw(v, id, light.getColor(colorRes), dark.getColor(colorRes));
    }

    /** Text colour from explicit light and dark values. */
    void textRaw(RemoteViews v, int id, int lightColor, int darkColor) {
        if (forced != null) v.setTextColor(id, forced ? darkColor : lightColor);
        else if (Build.VERSION.SDK_INT >= 31) v.setColorInt(id, "setTextColor", lightColor, darkColor);
        else v.setTextColor(id, nightNow ? darkColor : lightColor);
    }

    /** A rounded background: the layout's own (which follows the phone) unless the mode is fixed. */
    void background(RemoteViews v, int id, int lightDrawable, int darkDrawable) {
        if (forced != null) v.setInt(id, "setBackgroundResource", forced ? darkDrawable : lightDrawable);
    }

    /** A flat background colour, such as a hairline. */
    void fill(RemoteViews v, int id, int colorRes) {
        if (forced != null) v.setInt(id, "setBackgroundColor", (forced ? dark : light).getColor(colorRes));
    }
}
