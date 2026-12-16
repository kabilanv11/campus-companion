package in.kabilan.campus;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.net.HttpURLConnection;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/**
 * Every 15 minutes (Android's shortest background interval), fetches widget/snapshot.json from the
 * data repo, which its GitHub Action rebuilds after each change. A newer snapshot than the one on the
 * phone replaces it, so Claude's changes reach the widget without opening the app.
 */
public class WidgetPull extends Worker {

    private static final String URL = "https://api.github.com/repos/kabilanv11/campus-data/contents/widget/snapshot.json?ref=main";
    private static final String WORK = "campus-widget-pull";

    public WidgetPull(@NonNull Context c, @NonNull WorkerParameters p) {
        super(c, p);
    }

    /** Starts the 15-minute pull if it isn't running yet. */
    static void schedule(Context c) {
        Constraints net = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(WidgetPull.class, 15, TimeUnit.MINUTES).setConstraints(net).build();
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, req);
    }

    static void cancel(Context c) {
        WorkManager.getInstance(c).cancelUniqueWork(WORK);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        String token = WidgetStore.token(c);
        if (token == null) return Result.success();
        try {
            HttpURLConnection get = WidgetSync.open(URL, token, "GET");
            get.setRequestProperty("Accept", "application/vnd.github.raw+json");
            String etag = WidgetStore.etag(c);
            if (etag != null) get.setRequestProperty("If-None-Match", etag);
            int code = get.getResponseCode();
            if (code == 200) {
                JSONObject remote = new JSONObject(WidgetSync.read(get.getInputStream()));
                WidgetStore.saveEtag(c, get.getHeaderField("ETag"));
                if (WidgetStore.saveRemote(c, remote)) CampusWidget.updateAll(c);
            }
            get.disconnect();
            // Push any taps that didn't make it earlier while we're online.
            WidgetSync.push(c);
        } catch (Exception e) {
            // Offline or a bad file: keep what the widget shows and try again next time.
        }
        return Result.success();
    }
}
