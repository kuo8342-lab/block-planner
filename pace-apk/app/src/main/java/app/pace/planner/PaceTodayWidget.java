package app.pace.planner;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 「步調・今天」 widget: the running focus timer (shared with the website and the desktop note), what is on now with
 * 開始專注／完成了, the rest of today (foldable), and quick buttons (＋ 新增 opens QuickAddActivity). Colours follow the
 * app's theme. Data: the user's synced documents (weeks~Monday, config~main for the theme, live~state for the timer),
 * cached so the widget still shows something offline. Refreshes about every 5 minutes, at each round's end, and on ↻.
 */
public class PaceTodayWidget extends AppWidgetProvider {
    static final String PREFS = "pace_widget", REFRESH = "app.pace.planner.REFRESH_TODAY", TICK = "app.pace.planner.TICK_TODAY";
    static final String ACT = "app.pace.planner.ACT_TODAY", FOLD = "app.pace.planner.FOLD_TODAY", SEG = "app.pace.planner.SEG_TODAY";
    static final long EVERY = 5 * 60 * 1000L;
    static final String K_RT = "rt", K_UID = "uid", K_CACHE = "cache", K_STATE = "state", K_FOLD = "fold";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        schedule(context);   // also runs after a restart of the phone and after an app update
        renderAll(context);
        refreshInBackground(context, goAsync(), null);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent.getAction();
        if (REFRESH.equals(a)) { prefs(context).edit().putString(K_STATE, "loading").apply(); renderAll(context); refreshInBackground(context, goAsync(), null); return; }
        if (TICK.equals(a)) { if (ids(context).length == 0) { cancel(context); return; } renderAll(context); refreshInBackground(context, goAsync(), null); return; }
        if (SEG.equals(a)) { renderAll(context); refreshInBackground(context, goAsync(), null); return; }   // a round or break just ended
        if (FOLD.equals(a)) { SharedPreferences p = prefs(context); p.edit().putBoolean(K_FOLD, !p.getBoolean(K_FOLD, false)).apply(); renderAll(context); return; }
        if (ACT.equals(a)) {
            String json = intent.getStringExtra("a"); if (json == null) return;
            toast(context, context.getString(R.string.w_working));
            refreshInBackground(context, goAsync(), json);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override public void onEnabled(Context context) { schedule(context); }
    @Override public void onDisabled(Context context) { cancel(context); }

    private static PendingIntent bc(Context c, String action, int code) {
        return PendingIntent.getBroadcast(c, code, new Intent(action).setClass(c, PaceTodayWidget.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    /** Every 5 minutes while the phone is awake. Not a wake-up alarm: a sleeping phone is left alone and the refresh runs as soon as it wakes. */
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.setRepeating(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + EVERY, EVERY, bc(c, TICK, 15));
    }
    static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) { am.cancel(bc(c, TICK, 15)); am.cancel(bc(c, SEG, 16)); }
    }
    /** Redraw when the current round or break ends (within about a minute; no exact-alarm permission needed). */
    private static void scheduleSegEnd(Context c, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        if (at <= 0) { am.cancel(bc(c, SEG, 16)); return; }
        am.setWindow(AlarmManager.RTC, at + 1000, 60000, bc(c, SEG, 16));
    }
    private static int[] ids(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, PaceTodayWidget.class)); }
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static void requestRefresh(Context c) { c.sendBroadcast(new Intent(REFRESH).setClass(c, PaceTodayWidget.class)); }
    private static void toast(Context c, String m) { if (m == null || m.isEmpty()) return; new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(c.getApplicationContext(), m, Toast.LENGTH_SHORT).show()); }

    /** Signs in with the linked account (saving a rotated sign-in). Null when the widget is not linked. */
    static Fs fs(Context app) throws Exception {
        SharedPreferences p = prefs(app);
        String rt = p.getString(K_RT, ""), uid = p.getString(K_UID, "");
        if (rt.isEmpty() || uid.isEmpty()) return null;
        TodayData td = new TodayData(app.getString(R.string.firebase_api_key), app.getString(R.string.firebase_project));
        Fs out;
        // test builds only (debuggable, prefs set through run-as): point at a local fake server instead of Firebase
        boolean test = (app.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0 && !p.getString("test_base", "").isEmpty();
        if (test) td.tokenUrl = p.getString("test_base", "") + "/token";
        String[] tokens = td.refresh(rt);
        if (!tokens[1].equals(rt)) p.edit().putString(K_RT, tokens[1]).apply();
        out = new Fs(app.getString(R.string.firebase_project), uid, tokens[0]);
        if (test) out.at(p.getString("test_base", "") + "/v1");
        return out;
    }

    /** Optionally runs a button press first, then reads today's blocks, the theme and the timer, caches them and redraws. */
    private static void refreshInBackground(Context context, PendingResult pending, String action) {
        final Context app = context.getApplicationContext();
        new Thread(() -> {
            SharedPreferences p = prefs(app);
            try {
                Fs fs;
                try { fs = fs(app); }
                catch (TodayData.HttpError e) { p.edit().putString(K_STATE, "relink").apply(); return; }   // sign-in revoked or expired
                if (fs == null) { p.edit().putString(K_STATE, "unlinked").apply(); if (action != null) toast(app, app.getString(R.string.w_need_link)); return; }
                if (action != null) {
                    try { toast(app, LiveFocus.run(fs, new JSONObject(action), System.currentTimeMillis())); }
                    catch (Exception e) { toast(app, app.getString(R.string.w_failed)); }
                }
                Calendar now = Calendar.getInstance();
                String monday = TodayData.monday(now);
                JSONObject week = fs.data("weeks~" + monday), cfg = fs.data("config~main"), live = fs.data("live~state");
                JSONArray arr = new JSONArray(), bs = week == null ? null : week.optJSONArray("blocks");
                int day = TodayData.dayIndex(now);
                for (int i = 0; bs != null && i < bs.length(); i++) {
                    JSONObject b = bs.optJSONObject(i);
                    if (b == null || b.optInt("day", -1) != day || b.optBoolean("skipped") || b.optBoolean("failed")) continue;
                    String st = b.optString("start", ""); if (st.length() < 4) continue;
                    String[] hm = st.split(":");
                    arr.put(new JSONObject().put("id", b.optString("id")).put("s", Integer.parseInt(hm[0].trim()) * 60 + Integer.parseInt(hm[1].trim())).put("m", b.optInt("minutes", 30))
                            .put("n", b.optString("name")).put("c", b.optString("cat")).put("start", st).put("done", b.optBoolean("done")));
                }
                JSONObject cache = new JSONObject().put("date", monday + "/" + day).put("week", monday).put("day", day).put("at", System.currentTimeMillis()).put("blocks", arr)
                        .put("skin", cfg == null ? "default" : cfg.optString("skin", "default"))
                        .put("focus", live == null || live.isNull("focus") ? JSONObject.NULL : live.optJSONObject("focus"))
                        .put("openUntil", live == null ? 0 : live.optDouble("openUntil", 0));
                p.edit().putString(K_CACHE, cache.toString()).putString(K_STATE, "ok").apply();
            } catch (Exception e) {
                p.edit().putString(K_STATE, "offline").apply();
                if (action != null) toast(app, app.getString(R.string.w_failed));
            } finally {
                renderAll(app);
                pending.finish();
            }
        }).start();
    }

    static void renderAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, PaceTodayWidget.class));
        if (ids.length == 0) return;
        RemoteViews v = views(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    /* ---------- the app's 18 themes: { background, text, muted, accent, text on accent, dark } ---------- */
    private static final Map<String, String[]> SKINS = new HashMap<>();
    static {
        String[][] t = {
            { "default", "#F7FAFF", "#1E2633", "#5B6575", "#2F62C9", "#FFFFFF", "0" }, { "night", "#141C3A", "#EEF1FF", "#AEB8E6", "#9DB2FF", "#0A0F1F", "1" },
            { "sakura", "#FFF4F7", "#4A2832", "#8F5A69", "#DC5A7B", "#FFFFFF", "0" }, { "ocean", "#EEF9FF", "#0F3346", "#3F6A82", "#0A74B4", "#FFFFFF", "0" },
            { "matcha", "#F6F9EE", "#2B3921", "#5E6F4E", "#4E7A38", "#FFFFFF", "0" }, { "neon", "#0E0E1A", "#E9FBFF", "#86A0B5", "#00E5FF", "#06060C", "1" },
            { "sunset", "#FFF5EC", "#3A2418", "#7F5F4C", "#E0603A", "#FFFFFF", "0" }, { "forest", "#132A20", "#E4F1E6", "#95B09C", "#7FD18B", "#0B1511", "1" },
            { "lavender", "#FAF6FF", "#2E2542", "#695F82", "#8A63D2", "#FFFFFF", "0" }, { "aurora", "#0B1E28", "#E6F6F2", "#8FB4B4", "#5EEAD4", "#050D16", "1" },
            { "snow", "#F6FAFE", "#1D2B3A", "#546677", "#3B82C4", "#FFFFFF", "0" }, { "coffee", "#FBF5EC", "#3B2A1F", "#705D4E", "#9A6A3F", "#FFFFFF", "0" },
            { "desert", "#FDF5E6", "#3D2B17", "#75603F", "#C2641F", "#FFFFFF", "0" }, { "candy", "#FFF6FA", "#3A2232", "#7D5A70", "#E0559B", "#FFFFFF", "0" },
            { "galaxy", "#150D2C", "#ECE6FF", "#A99BCF", "#C084FC", "#0A0618", "1" }, { "autumn", "#FDF6EE", "#3B2216", "#7A5A45", "#C2410C", "#FFFFFF", "0" },
            { "rain", "#131D28", "#E1EBF5", "#8EA3B8", "#7FB2E5", "#0D141C", "1" }, { "ink", "#FAF8F3", "#1F1F1F", "#66625A", "#2B2B2B", "#FFFFFF", "0" } };
        for (String[] r : t) SKINS.put(r[0], r);
    }
    static int[] palette(Context c) {
        String skin = "default";
        try { skin = new JSONObject(prefs(c).getString(K_CACHE, "{}")).optString("skin", "default"); } catch (Exception ignored) { }
        String[] r = SKINS.containsKey(skin) ? SKINS.get(skin) : SKINS.get("default");
        return new int[] { Color.parseColor(r[1]), Color.parseColor(r[2]), Color.parseColor(r[3]), Color.parseColor(r[4]), Color.parseColor(r[5]), "1".equals(r[6]) ? 1 : 0 };
    }
    private static int alpha(int color, int a) { return (color & 0x00FFFFFF) | (a << 24); }

    /** ImageViews hold white shapes; tinting them gives the theme colour and its transparency. */
    private static void tint(RemoteViews v, int id, int color) { v.setInt(id, "setColorFilter", color | 0xFF000000); v.setInt(id, "setImageAlpha", Color.alpha(color)); }
    private static void btn(RemoteViews v, int bg, int txt, int fill, int text) { tint(v, bg, fill); v.setTextColor(txt, text); }
    private static PendingIntent act(Context c, JSONObject a, int code) {
        Intent i = new Intent(ACT).setClass(c, PaceTodayWidget.class).putExtra("a", a.toString());
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews views(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.pace_today);
        SharedPreferences p = prefs(c);
        String state = p.getString(K_STATE, p.getString(K_RT, "").isEmpty() ? "unlinked" : "loading");
        int[] pal = palette(c); int bg = pal[0], fg = pal[1], sub = pal[2], ac = pal[3], on = pal[4]; boolean dark = pal[5] == 1;
        Calendar now = Calendar.getInstance(); long nowMs = now.getTimeInMillis();
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        boolean folded = p.getBoolean(K_FOLD, false);

        // theme
        tint(v, R.id.w_bg, bg); tint(v, R.id.w_accent, ac);
        tint(v, R.id.n_bg, dark ? alpha(0xFFFFFF, 0x16) : alpha(0xFFFFFF, 0xD0));
        for (int[] b : new int[][] { { R.id.w_fold_bg, R.id.w_fold_txt }, { R.id.w_ref_bg, R.id.w_ref_txt } }) btn(v, b[0], b[1], alpha(ac, 0x1F), ac);
        btn(v, R.id.b_add_bg, R.id.b_add_txt, ac, on);
        v.setTextColor(R.id.w_clock, fg); v.setTextColor(R.id.w_date, fg); v.setTextColor(R.id.today_updated, sub);
        v.setTextColor(R.id.n_label, ac); v.setTextColor(R.id.today_main, fg); v.setTextColor(R.id.n_time, sub);
        v.setTextColor(R.id.w_next_title, fg); v.setTextColor(R.id.today_list, sub);
        boolean en = "en".equals(c.getResources().getConfiguration().locale.getLanguage());
        String[] days = en ? new String[] { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" } : new String[] { "週一", "週二", "週三", "週四", "週五", "週六", "週日" };
        v.setTextViewText(R.id.w_date, days[TodayData.dayIndex(now)] + "・" + (now.get(Calendar.MONTH) + 1) + "/" + now.get(Calendar.DAY_OF_MONTH));
        v.setTextViewText(R.id.w_fold_txt, folded ? "›" : "⌄");

        JSONObject cache = new JSONObject();
        try { cache = new JSONObject(p.getString(K_CACHE, "{}")); } catch (Exception ignored) { }
        boolean haveToday = (TodayData.monday(now) + "/" + TodayData.dayIndex(now)).equals(cache.optString("date"));
        String updated = "";
        if (haveToday) { Calendar at = Calendar.getInstance(); at.setTimeInMillis(cache.optLong("at")); updated = c.getString(R.string.today_updated, hm(at.get(Calendar.HOUR_OF_DAY) * 60 + at.get(Calendar.MINUTE))); }
        if ("offline".equals(state) && haveToday) updated += " · " + c.getString(R.string.today_offline_short);
        v.setTextViewText(R.id.today_updated, updated);

        // the focus timer
        JSONObject f = cache.optJSONObject("focus");
        boolean focusing = false;
        if (f != null) {
            boolean paused = f.optDouble("paused", 0) > 0;
            double t = paused ? f.optDouble("paused") : nowMs;
            LiveFocus.S s = LiveFocus.at(f, t);
            if (!s.finished) {
                focusing = true;
                boolean brk = "break".equals(s.phase);
                int card = brk ? Color.parseColor("#2E8B57") : ac, txt = brk ? Color.WHITE : on;
                tint(v, R.id.f_bg, card);
                for (int id : new int[] { R.id.f_label, R.id.f_round, R.id.f_name, R.id.f_time, R.id.f_all }) v.setTextColor(id, txt);
                v.setTextViewText(R.id.f_label, paused ? c.getString(brk ? R.string.w_paused_break : R.string.w_paused_focus) : brk ? c.getString(R.string.w_break, Math.round(s.brk / 60000)) : c.getString(R.string.w_focusing));
                v.setTextViewText(R.id.f_round, s.single ? c.getString(R.string.w_single) : c.getString(R.string.w_round, s.round, s.rounds));
                v.setTextViewText(R.id.f_name, f.optString("name"));
                long left = (long) Math.max(0, s.segEnd - t);
                v.setChronometer(R.id.f_time, SystemClock.elapsedRealtime() + left, null, !paused);
                v.setChronometerCountDown(R.id.f_time, true);
                v.setProgressBar(R.id.f_bar, 1000, (int) (1000 * (1 - left / Math.max(1.0, s.segEnd - s.segStart))), false);
                double eta = LiveFocus.eta(s) + (paused ? nowMs - t : 0); Calendar e = Calendar.getInstance(); e.setTimeInMillis((long) eta);
                v.setTextViewText(R.id.f_all, c.getString(R.string.w_all, (int) (s.workMs / 60000), (int) Math.round(s.total / 60000), (int) Math.min(100, Math.round(s.workMs / Math.max(1, s.total) * 100)), hm(e.get(Calendar.HOUR_OF_DAY) * 60 + e.get(Calendar.MINUTE))));
                int ghost = alpha(txt, 0x2E);
                btn(v, R.id.f_pause_bg, R.id.f_pause_txt, ghost, txt); btn(v, R.id.f_skip_bg, R.id.f_skip_txt, ghost, txt); btn(v, R.id.f_stop_bg, R.id.f_stop_txt, ghost, txt);
                btn(v, R.id.f_done_bg, R.id.f_done_txt, txt, card);
                v.setTextViewText(R.id.f_pause_txt, paused ? "▶\uFE0E" : "❚❚");
                v.setViewVisibility(R.id.f_skip, brk && !paused ? View.VISIBLE : View.GONE);
                try {
                    v.setOnClickPendingIntent(R.id.f_pause, act(c, new JSONObject().put("op", paused ? "resume" : "pause"), 20));
                    v.setOnClickPendingIntent(R.id.f_skip, act(c, new JSONObject().put("op", "skip"), 21));
                    v.setOnClickPendingIntent(R.id.f_done, act(c, new JSONObject().put("op", "done"), 22));
                    v.setOnClickPendingIntent(R.id.f_stop, act(c, new JSONObject().put("op", "stop"), 23));
                } catch (Exception ignored) { }
                scheduleSegEnd(c, paused ? 0 : (long) s.segEnd);
            } else if (nowMs - s.segStart > 60000 && cache.optDouble("openUntil", 0) < nowMs && !p.getBoolean("finishTried" + (long) f.optDouble("start"), false)) {
                // time is up and the website is closed: end it and record the minutes once
                p.edit().putBoolean("finishTried" + (long) f.optDouble("start"), true).apply();
                try { c.sendBroadcast(new Intent(ACT).setClass(c, PaceTodayWidget.class).putExtra("a", new JSONObject().put("op", "finish").put("start", f.optDouble("start")).toString())); } catch (Exception ignored) { }
            }
        }
        v.setViewVisibility(R.id.f_card, focusing ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.today_body, focusing ? View.GONE : View.VISIBLE);   // the timer card already shows what is on
        if (!focusing) scheduleSegEnd(c, 0);

        // now / next and the rest of today
        List<JSONObject> left = new ArrayList<>();
        JSONArray arr = cache.optJSONArray("blocks");
        for (int i = 0; haveToday && arr != null && i < arr.length(); i++) { JSONObject b = arr.optJSONObject(i); if (b != null && b.optInt("s") + b.optInt("m") > nowMin) left.add(b); }
        java.util.Collections.sort(left, (a, b) -> a.optInt("s") - b.optInt("s"));
        String label = c.getString(R.string.w_now), main, time = "", list = "";
        v.setViewVisibility(R.id.n_acts, View.GONE);
        v.setTextViewText(R.id.w_next_title, "");
        if ("unlinked".equals(state) && !haveToday) { main = c.getString(R.string.today_unlinked_title); time = c.getString(R.string.today_unlinked_hint); }
        else if ("relink".equals(state)) { main = c.getString(R.string.today_relink_title); time = c.getString(R.string.today_unlinked_hint); }
        else if (!haveToday) main = c.getString("offline".equals(state) ? R.string.today_offline : R.string.today_loading);
        else {
            JSONObject cur = null; for (JSONObject b : left) if (b.optInt("s") <= nowMin && !b.optBoolean("done")) { cur = b; break; }
            int from;
            if (cur != null) {
                int s = cur.optInt("s"), e = s + cur.optInt("m");
                main = cur.optString("n"); time = c.getString(R.string.w_until, hm(s), hm(e), e - nowMin);
                v.setViewVisibility(R.id.n_acts, View.VISIBLE);
                v.setViewVisibility(R.id.n_start, focusing ? View.GONE : View.VISIBLE);
                btn(v, R.id.n_start_bg, R.id.n_start_txt, ac, on); btn(v, R.id.n_done_bg, R.id.n_done_txt, alpha(ac, 0x1F), ac);
                try {
                    v.setOnClickPendingIntent(R.id.n_start, act(c, new JSONObject().put("op", "start").put("id", cur.optString("id")).put("week", cache.optString("week")).put("name", cur.optString("n"))
                            .put("minutes", cur.optInt("m")).put("start", cur.optString("start")).put("day", cache.optInt("day")), 24));
                    v.setOnClickPendingIntent(R.id.n_done, act(c, new JSONObject().put("op", "blockDone").put("week", cache.optString("week")).put("id", cur.optString("id")), 25));
                } catch (Exception ignored) { }
                from = left.indexOf(cur) + 1;
            } else {
                JSONObject nx = null; for (JSONObject b : left) if (b.optInt("s") > nowMin && !b.optBoolean("done")) { nx = b; break; }
                if (nx != null) { label = c.getString(R.string.w_next_up); main = nx.optString("n"); time = c.getString(R.string.w_starts, hm(nx.optInt("s"))); from = left.indexOf(nx) + 1; }
                else { main = c.getString(R.string.w_free); time = c.getString(R.string.w_free_hint); from = left.size(); }
            }
            StringBuilder sb = new StringBuilder(); int n = 0;
            for (int i = from; i < left.size(); i++) { JSONObject b = left.get(i); if (b.optBoolean("done")) continue; n++; if (n <= 4) sb.append(sb.length() > 0 ? "\n" : "").append(hm(b.optInt("s"))).append("   ").append(b.optString("n")); }
            if (n > 4) sb.append("\n").append(c.getString(R.string.today_more, n - 4));
            list = sb.toString();
            if (n > 0) v.setTextViewText(R.id.w_next_title, c.getString(R.string.w_next_title, n));
        }
        v.setTextViewText(R.id.n_label, label); v.setTextViewText(R.id.today_main, main); v.setTextViewText(R.id.n_time, time);
        v.setTextViewText(R.id.today_list, list);
        v.setViewVisibility(R.id.w_more, folded || list.isEmpty() ? View.GONE : View.VISIBLE);

        // buttons
        v.setOnClickPendingIntent(R.id.today_body, PaceWidget.open(c, "", 10));
        v.setOnClickPendingIntent(R.id.today_add, PendingIntent.getActivity(c, 12, new Intent(c, QuickAddActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        v.setOnClickPendingIntent(R.id.w_fold, bc(c, FOLD, 17));
        PendingIntent refresh = bc(c, REFRESH, 14);
        v.setOnClickPendingIntent(R.id.today_head, refresh);
        v.setOnClickPendingIntent(R.id.today_refresh, refresh);
        return v;
    }

    private static String hm(int min) { return String.format(Locale.US, "%02d:%02d", min / 60 % 24, min % 60); }
}
