package in.kabilan.campus;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the widget keeps on the phone: the app's latest snapshot, the data-repo token, and the
 * Present / Absent taps not yet taken by the app. Kept in the app's private storage.
 */
final class WidgetStore {

    private static final String PREFS = "campus_widget";
    private static final String SNAPSHOT = "snapshot";
    private static final String TOKEN = "token";
    private static final String MARKS = "marks";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void save(Context c, String snapshot, String token) {
        SharedPreferences.Editor e = prefs(c).edit().putString(SNAPSHOT, snapshot);
        if (token == null || token.isEmpty()) e.remove(TOKEN);
        else e.putString(TOKEN, token);
        e.apply();
    }

    static JSONObject snapshot(Context c) {
        String s = prefs(c).getString(SNAPSHOT, null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    static String token(Context c) {
        return prefs(c).getString(TOKEN, null);
    }

    static synchronized JSONArray marks(Context c) {
        try {
            return new JSONArray(prefs(c).getString(MARKS, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static void saveMarks(Context c, JSONArray a) {
        prefs(c).edit().putString(MARKS, a.toString()).commit();
    }

    static String isoNow() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date());
    }

    /** Queues a tap. A later tap on the same class replaces the earlier one. */
    static synchronized void addMark(Context c, String id, String status) {
        JSONObject snap = snapshot(c);
        JSONObject session = snap == null ? null : snap.optJSONObject("sessions") == null ? null : snap.optJSONObject("sessions").optJSONObject(id);
        if (session == null) return;
        try {
            JSONObject m = new JSONObject();
            m.put("id", id);
            m.put("date", session.optString("date"));
            m.put("start", session.optString("start"));
            m.put("course", session.optString("course"));
            m.put("kind", session.optString("kind", "regular"));
            m.put("status", status);
            m.put("markedAt", isoNow());
            m.put("synced", false);
            JSONArray old = marks(c);
            JSONArray next = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                JSONObject o = old.optJSONObject(i);
                if (o != null && !id.equals(o.optString("id"))) next.put(o);
            }
            next.put(m);
            saveMarks(c, next);
        } catch (JSONException ignored) {
            // A malformed snapshot: the tap is dropped and the pills stay.
        }
    }

    /** The status a class row should show: a queued tap wins over what the app last knew. */
    static String statusFor(Context c, JSONObject snap, String id) {
        JSONArray m = marks(c);
        for (int i = m.length() - 1; i >= 0; i--) {
            JSONObject o = m.optJSONObject(i);
            if (o != null && id.equals(o.optString("id"))) return o.optString("status");
        }
        JSONObject sessions = snap.optJSONObject("sessions");
        JSONObject s = sessions == null ? null : sessions.optJSONObject(id);
        String st = s == null ? null : s.optString("status", null);
        return st == null || st.isEmpty() ? null : st;
    }

    static synchronized List<JSONObject> unsynced(Context c) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray m = marks(c);
        for (int i = 0; i < m.length(); i++) {
            JSONObject o = m.optJSONObject(i);
            if (o != null && !o.optBoolean("synced")) out.add(o);
        }
        return out;
    }

    /** Flags the given taps as pushed to the data repo; a newer tap on the same class stays unsynced. */
    static synchronized void markSynced(Context c, List<JSONObject> pushed) {
        JSONArray m = marks(c);
        try {
            for (int i = 0; i < m.length(); i++) {
                JSONObject o = m.getJSONObject(i);
                for (JSONObject p : pushed) {
                    if (p.optString("id").equals(o.optString("id")) && p.optString("markedAt").equals(o.optString("markedAt"))) o.put("synced", true);
                }
            }
        } catch (JSONException ignored) {
            return;
        }
        saveMarks(c, m);
    }

    /** Hands every queued tap to the app and clears the queue. */
    static synchronized JSONArray takeMarks(Context c) {
        JSONArray m = marks(c);
        saveMarks(c, new JSONArray());
        return m;
    }
}
