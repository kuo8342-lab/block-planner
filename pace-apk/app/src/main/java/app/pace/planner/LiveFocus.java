package app.pace.planner;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;
import java.util.Random;

/**
 * The focus timer shared with the website and the desktop note, kept in the synced document live/state as d.focus.
 * Same rules as the website: work and break rounds take turns until the work adds up to total; with a plan (fitted
 * into a block's time slot) each round has its own length. Minutes are recorded once per timer (focusDone on the block).
 * Plain Java (no Android classes) so it can be unit-tested.
 */
public final class LiveFocus {
    public static final class S {
        public double total, work, brk, segStart, segEnd, doneMs, workMs; public double[] plan = new double[0];
        public boolean single, finished; public String phase; public int round, rounds;
    }

    public static S at(JSONObject f, double t) {
        S s = new S();
        s.total = f.optDouble("total", 0); s.work = f.optDouble("work", 25 * 60000); s.brk = f.optDouble("brk", 0);
        s.single = "single".equals(f.optString("mode")); s.phase = f.optString("phase", "work"); s.round = f.optInt("round", 1);
        s.segStart = f.optDouble("segStart", 0); s.segEnd = f.optDouble("segEnd", 0); s.doneMs = f.optDouble("doneMs", 0);
        JSONArray pl = f.optJSONArray("plan");
        if (pl != null) { s.plan = new double[pl.length()]; for (int i = 0; i < pl.length(); i++) s.plan[i] = pl.optDouble(i); }
        for (int guard = 0; t >= s.segEnd && guard < 300; guard++) {
            if ("work".equals(s.phase)) {
                s.doneMs += s.segEnd - s.segStart;
                if (s.doneMs >= s.total - 1000) { s.finished = true; s.segStart = s.segEnd; break; }
                s.phase = "break"; s.segStart = s.segEnd; s.segEnd = s.segStart + s.brk;
            } else { s.round++; s.phase = "work"; s.segStart = s.segEnd; s.segEnd = s.segStart + segLen(s); }
        }
        s.workMs = s.doneMs + ("work".equals(s.phase) && !s.finished ? Math.max(0, Math.min(t, s.segEnd) - s.segStart) : 0);
        s.rounds = s.plan.length > 0 ? s.plan.length : s.single ? 1 : (int) Math.ceil(s.total / Math.max(1, s.work));
        return s;
    }
    static double segLen(S s) {
        double left = s.total - s.doneMs;
        double b = s.plan.length > 0 ? (s.round <= s.plan.length ? s.plan[s.round - 1] : left) : s.single ? s.total : s.work;
        return Math.min(b, left);
    }
    public static double eta(S s) {
        double t = s.segEnd;
        if (s.plan.length > 0) { for (int r = s.round + 1; r <= s.plan.length; r++) t += ("break".equals(s.phase) && r == s.round + 1 ? 0 : s.brk) + s.plan[r - 1]; }
        else { double left = s.total - s.doneMs - ("work".equals(s.phase) ? s.segEnd - s.segStart : 0); while (left > 0) { double w = Math.min(s.single ? s.total : s.work, left); t += s.brk + w; left -= w; } }
        return t;
    }
    /** 方塊有時段時，專注＋休息都排在這段時間裡：100 分鐘 = 25・10・25・10・30（最後不夠一次休息就併進專注） */
    public static double[] plan(double win, String mode, double workMin, double brkMin) {
        if ("single".equals(mode)) return new double[] { win };
        double work = workMin * 60000, brk = brkMin * 60000, left = win;
        java.util.ArrayList<Double> out = new java.util.ArrayList<>();
        while (left > 0) { double w = Math.min(work, left); left -= w; if (left < brk + 300000) { out.add(w + left); break; } out.add(w); left -= brk; }
        double[] r = new double[out.size()]; for (int i = 0; i < r.length; i++) r[i] = out.get(i); return r;
    }

    /** Runs one button press. Returns the message to show; throws when the network fails. */
    public static String run(Fs fs, JSONObject a, long now) throws Exception {
        String op = a.optString("op");
        switch (op) {
            case "addTask": {
                String id = newId();
                JSONObject d = new JSONObject().put("title", a.getString("title")).put("minutes", a.optInt("minutes", 30)).put("cat", guessCat(a.getString("title")))
                        .put("showFrom", ymd(Calendar.getInstance())).put("due", a.optString("due", "")).put("done", false).put("createdAt", iso(now));
                fs.put("tasks~" + id, "tasks/" + id, d);
                return "已加入任務「" + a.getString("title") + "」";
            }
            case "addGoal": {
                String id = newId(), due = a.optString("due", "");
                long days = 0;
                if (!due.isEmpty()) { Calendar c = parseYmd(due), t = Calendar.getInstance(); zero(t); days = Math.max(1, Math.round((c.getTimeInMillis() - t.getTimeInMillis()) / 86400000.0)); }
                fs.put("goals~" + id, "goals/" + id, new JSONObject().put("title", a.getString("title")).put("due", due).put("createdAt", iso(now)).put("totalDays", days));
                return "已建立目標「" + a.getString("title") + "」，步驟可以在步調裡加";
            }
            case "blockDone": {
                String week = a.getString("week");
                JSONObject d = fs.data("weeks~" + week); JSONObject b = block(d, a.getString("id"));
                if (b == null) return "找不到這個方塊，可能已經改過了";
                b.put("done", true); b.remove("skipped"); b.remove("failed");
                fs.put("weeks~" + week, "weeks/" + week, d);
                return "完成「" + b.optString("name") + "」";
            }
        }
        // the timer: read the newest state, change it, write back only the timer fields of live/state
        JSONObject live = fs.data("live~state");
        JSONObject f = live == null ? null : live.optJSONObject("focus");
        boolean active = f != null && !at(f, f.optDouble("paused", 0) > 0 ? f.optDouble("paused") : now).finished;
        Object next = f; String msg;
        if ("start".equals(op)) {
            if (active) return "已經有一個專注在進行";
            JSONObject pomo = live == null ? null : live.optJSONObject("pomo");
            String mode = pomo == null ? "split" : pomo.optString("mode", "split");
            double work = pomo == null ? 25 : pomo.optDouble("work", 25), brk = pomo == null ? 10 : pomo.optDouble("brk", 10);
            Calendar st = parseYmd(a.getString("week")); st.add(Calendar.DAY_OF_MONTH, a.getInt("day"));
            String[] hm = a.getString("start").split(":"); st.set(Calendar.HOUR_OF_DAY, Integer.parseInt(hm[0].trim())); st.set(Calendar.MINUTE, Integer.parseInt(hm[1].trim()));
            double len = a.getDouble("minutes") * 60000, win = Math.min(len, st.getTimeInMillis() + len - now);
            JSONObject n = new JSONObject().put("id", a.getString("id")).put("week", a.getString("week")).put("taskId", JSONObject.NULL).put("name", a.getString("name"))
                    .put("mode", mode).put("phase", "work").put("round", 1).put("total", len).put("work", work * 60000).put("brk", brk * 60000).put("doneMs", 0)
                    .put("start", now).put("segStart", now).put("segEnd", now).put("end", now).put("plan", JSONObject.NULL).put("paused", JSONObject.NULL);
            if (win >= 600000) { double[] p = plan(win, mode, work, brk); JSONArray pa = new JSONArray(); double sum = 0; for (double x : p) { pa.put(x); sum += x; } n.put("plan", pa).put("total", sum); }
            S s = at(n, now); s.segEnd = now + segLen(s); n.put("segEnd", s.segEnd).put("end", eta(s));
            next = n; msg = "開始專注「" + a.getString("name") + "」";
        } else if (f == null) return "目前沒有在專注";
        else if ("pause".equals(op) && f.optDouble("paused", 0) <= 0) {
            S s = at(f, now); copy(s, f); f.put("paused", now); msg = "已暫停";
        } else if ("resume".equals(op) && f.optDouble("paused", 0) > 0) {
            double dur = now - f.getDouble("paused");
            for (String k : new String[] { "start", "segStart", "segEnd", "end" }) f.put(k, f.optDouble(k) + dur);
            f.put("paused", JSONObject.NULL); msg = "繼續專注";
        } else if ("skip".equals(op)) {
            S s = at(f, now);
            if ("break".equals(s.phase)) { copy(s, f); f.put("segEnd", now); s = at(f, now); }
            copy(s, f); f.put("end", eta(s)); msg = "跳過休息";
        } else if ("stop".equals(op) || "done".equals(op) || "finish".equals(op)) {
            if ("finish".equals(op) && f.optDouble("start") != a.optDouble("start")) return "";
            double t = f.optDouble("paused", 0) > 0 ? f.getDouble("paused") : now;
            int mins = (int) Math.round(at(f, t).workMs / 60000);
            record(fs, f, mins, "done".equals(op));
            next = JSONObject.NULL; msg = "done".equals(op) ? "完成「" + f.optString("name") + "」，專注了 " + mins + " 分鐘" : "已停止，記下 " + mins + " 分鐘";
        } else return "";
        fs.patch("live~state", new JSONObject().put("p", "live/state").put("t", now).put("del", false)
                .put("d", new JSONObject().put("focus", next).put("focusBy", "note").put("focusRev", now)), "p", "t", "del", "d.focus", "d.focusBy", "d.focusRev");
        return msg;
    }

    static void copy(S s, JSONObject f) throws Exception {
        f.put("phase", s.phase).put("round", s.round).put("segStart", s.segStart).put("segEnd", s.segEnd).put("doneMs", s.doneMs);
    }
    static JSONObject block(JSONObject week, String id) {
        JSONArray bs = week == null ? null : week.optJSONArray("blocks");
        for (int i = 0; bs != null && i < bs.length(); i++) { JSONObject b = bs.optJSONObject(i); if (b != null && id.equals(b.optString("id"))) return b; }
        return null;
    }
    /** Adds the minutes to the block (or task) unless this timer was already counted there. */
    static void record(Fs fs, JSONObject f, int mins, boolean done) throws Exception {
        String id = f.optString("id", ""), taskId = f.optString("taskId", ""), week = f.optString("week", "");
        if ("null".equals(id)) id = ""; if ("null".equals(taskId)) taskId = "";
        double start = f.optDouble("start");
        JSONObject target, doc = null; String name, path;
        if (!id.isEmpty() && !week.isEmpty()) { doc = fs.data("weeks~" + week); target = block(doc, id); name = "weeks~" + week; path = "weeks/" + week; }
        else if (!taskId.isEmpty()) { doc = fs.data("tasks~" + taskId); target = doc; name = "tasks~" + taskId; path = "tasks/" + taskId; }
        else return;
        if (target == null) return;
        JSONArray log = target.optJSONArray("focusDone"); if (log == null) log = new JSONArray();
        boolean counted = false; for (int i = 0; i < log.length(); i++) if (log.optDouble(i) == start) counted = true;
        if (!counted) {
            if (mins > 0) target.put("actual", target.optLong("actual", 0) + mins);
            log.put(start); JSONArray last = new JSONArray(); for (int i = Math.max(0, log.length() - 5); i < log.length(); i++) last.put(log.get(i));
            target.put("focusDone", last);
        }
        if (done) { target.put("done", true); target.remove("skipped"); target.remove("failed"); }
        fs.put(name, path, doc);
    }

    public static String guessCat(String s) {
        if (s.matches("(?s).*(英文|英檢|德文).*")) return "lang";
        if (s.matches("(?is).*(程式|python|kibo|innoserve|apcs|自主學習|kotlin).*")) return "code";
        if (s.matches("(?s).*(休息|放空|自由|散步).*")) return "rest";
        return "study";
    }
    static String newId() { String a = "0123456789abcdefghijklmnopqrstuvwxyz"; Random r = new Random(); StringBuilder b = new StringBuilder(); for (int i = 0; i < 8; i++) b.append(a.charAt(r.nextInt(36))); return b.toString(); }
    static String ymd(Calendar c) { return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)); }
    static Calendar parseYmd(String s) { String[] p = s.split("-"); Calendar c = Calendar.getInstance(); zero(c); c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2])); return c; }
    static void zero(Calendar c) { c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0); }
    static String iso(long ms) { java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US); f.setTimeZone(java.util.TimeZone.getTimeZone("UTC")); return f.format(new java.util.Date(ms)); }

    /** 「英文單字 30分 12/20」→ { title, minutes, due } */
    public static JSONObject parseQuick(String text, Calendar today) throws Exception {
        String t = " " + text.trim() + " "; int mins = 30; String due = "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d+)\\s*分(鐘)?").matcher(t);
        if (m.find()) { mins = Math.max(5, Integer.parseInt(m.group(1))); t = m.replaceFirst(" "); }
        m = java.util.regex.Pattern.compile("(\\d{1,2})\\s*/\\s*(\\d{1,2})").matcher(t);
        if (m.find()) {
            Calendar c = (Calendar) today.clone(); zero(c); Calendar d = (Calendar) c.clone();
            d.set(Calendar.MONTH, Integer.parseInt(m.group(1)) - 1); d.set(Calendar.DAY_OF_MONTH, Integer.parseInt(m.group(2)));
            if (d.before(c)) d.add(Calendar.YEAR, 1);
            due = ymd(d); t = m.replaceFirst(" ");
        }
        return new JSONObject().put("title", t.trim().replaceAll("\\s+", " ")).put("minutes", mins).put("due", due);
    }
}
