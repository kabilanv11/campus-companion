package in.kabilan.campus;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

/** The app's side of the widget: it hands over a snapshot and the token, and takes the queued taps (src/native/widget.ts). */
@CapacitorPlugin(name = "CampusWidget")
public class CampusWidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        String snapshot = call.getString("snapshot");
        if (snapshot == null) {
            call.reject("snapshot missing");
            return;
        }
        WidgetStore.save(getContext(), snapshot, call.getString("token"));
        try {
            WidgetStore.saveDoneTasks(getContext(), call.getArray("doneTasks", new JSArray()));
        } catch (Exception ignored) {
            // an older app build: no ticks to carry
        }
        CampusWidget.updateAll(getContext());
        WidgetPull.schedule(getContext());
        call.resolve();
    }

    @PluginMethod
    public void takeMarks(PluginCall call) {
        JSONArray taken = WidgetStore.takeMarks(getContext());
        JSArray marks = new JSArray();
        for (int i = 0; i < taken.length(); i++) {
            JSONObject o = taken.optJSONObject(i);
            if (o == null) continue;
            o.remove("synced");
            marks.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("marks", marks);
        call.resolve(ret);
    }
}
