package in.kabilan.campus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * The widget's own broadcasts (not exported, so no other app can mark attendance): a Present or
 * Absent tap, and the alarm for the widget's next change. A tap redraws at once, then tries to push
 * the mark to the data repo in the background.
 */
public class WidgetActions extends BroadcastReceiver {

    static final String ACTION_MARK = "in.kabilan.campus.widget.MARK";

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String action = intent.getAction();
        if (ACTION_MARK.equals(action)) {
            String id = intent.getStringExtra("id");
            String status = intent.getStringExtra("status");
            if (id != null && ("present".equals(status) || "absent".equals(status))) WidgetStore.addMark(c, id, status);
        }
        CampusWidget.updateAll(c);
        if (WidgetStore.unsynced(c).isEmpty()) return;
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                WidgetSync.push(c);
            } finally {
                pending.finish();
            }
        }).start();
    }
}
