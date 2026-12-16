package in.kabilan.campus;

import android.content.Context;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Pushes the widget's taps to sessions.json in the data repo, so a mark made on the home screen
 * syncs without opening the app. Same rules as the app's sync: the newer updatedAt wins, nothing is
 * deleted, and a clash with another commit is read again and retried once.
 */
final class WidgetSync {

    private static final String CONTENTS = "https://api.github.com/repos/kabilanv11/campus-data/contents/sessions.json";
    private static final String BRANCH = "main";

    private WidgetSync() {}

    static synchronized void push(Context c) {
        String token = WidgetStore.token(c);
        List<JSONObject> marks = WidgetStore.unsynced(c);
        if (token == null || marks.isEmpty()) return;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                int code = pushOnce(token, marks);
                if (code == 200 || code == 201) {
                    WidgetStore.markSynced(c, marks);
                    return;
                }
                if (code != 409 && code != 422) return;
            } catch (Exception e) {
                return; // Offline or GitHub down: the taps stay queued for the next try or for the app.
            }
        }
    }

    private static int pushOnce(String token, List<JSONObject> marks) throws Exception {
        HttpURLConnection get = open(CONTENTS + "?ref=" + BRANCH, token, "GET");
        int code = get.getResponseCode();
        JSONObject root;
        String sha = null;
        if (code == 200) {
            JSONObject file = new JSONObject(read(get.getInputStream()));
            sha = file.getString("sha");
            String b64 = file.getString("content").replace("\n", "");
            root = new JSONObject(new String(Base64.decode(b64, Base64.DEFAULT), StandardCharsets.UTF_8));
        } else if (code == 404) {
            root = new JSONObject();
            root.put("schema_version", 1);
            root.put("sessions", new JSONArray());
        } else {
            return code;
        }
        get.disconnect();

        JSONArray sessions = root.optJSONArray("sessions");
        if (sessions == null) sessions = new JSONArray();
        List<JSONObject> list = new ArrayList<>();
        for (int i = 0; i < sessions.length(); i++) list.add(sessions.getJSONObject(i));

        boolean changed = false;
        for (JSONObject m : marks) {
            String id = m.getString("id");
            String at = m.getString("markedAt");
            JSONObject found = null;
            for (JSONObject s : list) if (id.equals(s.optString("id"))) found = s;
            if (found != null) {
                if (found.optString("updatedAt", "").compareTo(at) > 0) continue; // a newer record wins
                found.put("status", m.getString("status"));
                found.put("markedAt", at);
                found.put("updatedAt", at);
                found.remove("source");
            } else {
                JSONObject s = new JSONObject();
                s.put("id", id);
                s.put("date", m.getString("date"));
                s.put("start", m.getString("start"));
                s.put("course", m.getString("course"));
                s.put("kind", m.optString("kind", "regular"));
                s.put("status", m.getString("status"));
                s.put("markedAt", at);
                s.put("updatedAt", at);
                list.add(s);
            }
            changed = true;
        }
        if (!changed) return 200;

        Collections.sort(list, (a, b) -> (a.optString("date") + a.optString("start") + a.optString("id")).compareTo(b.optString("date") + b.optString("start") + b.optString("id")));
        JSONArray out = new JSONArray();
        for (JSONObject s : list) out.put(s);
        root.put("sessions", out);
        String text = root.toString(1).replace("\\/", "/") + "\n";

        JSONObject body = new JSONObject();
        body.put("message", "app: widget marks in sessions.json");
        body.put("content", Base64.encodeToString(text.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP));
        body.put("branch", BRANCH);
        if (sha != null) body.put("sha", sha);

        HttpURLConnection put = open(CONTENTS, token, "PUT");
        put.setDoOutput(true);
        put.setRequestProperty("Content-Type", "application/json");
        try (OutputStream os = put.getOutputStream()) {
            os.write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
        int putCode = put.getResponseCode();
        put.disconnect();
        return putCode;
    }

    private static HttpURLConnection open(String url, String token, String method) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        c.setUseCaches(false);
        c.setRequestProperty("Accept", "application/vnd.github+json");
        c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
        c.setRequestProperty("Authorization", "Bearer " + token);
        return c;
    }

    private static String read(InputStream in) throws Exception {
        try (InputStream s = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = s.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }
}
