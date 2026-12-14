package app.pace.planner;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Calendar;

/**
 * The widget's buttons against a fake Firestore (PACE_FAKE_FS, e.g. http://127.0.0.1:8199/v1, the desktop note's test
 * server). Skipped when it is not set. The pure timer rules are tested without it.
 */
public class LiveFocusTest {
    @Test
    public void planFitsTheBlock() {
        double[] p = LiveFocus.plan(100 * 60000, "split", 25, 10);
        assertEquals(3, p.length);
        assertEquals(25 * 60000, p[0], 1); assertEquals(25 * 60000, p[1], 1); assertEquals(30 * 60000, p[2], 1);
        assertEquals(1, LiveFocus.plan(20 * 60000, "split", 25, 10).length);
    }

    @Test
    public void roundsAdvanceWithTime() throws Exception {
        long t0 = 1_000_000_000L; double M = 60000;
        JSONObject f = new JSONObject().put("mode", "split").put("phase", "work").put("round", 1).put("total", 80 * M).put("work", 25 * M).put("brk", 10 * M)
                .put("doneMs", 0).put("start", t0).put("segStart", t0).put("segEnd", t0 + 25 * M).put("plan", new JSONArray().put(25 * M).put(25 * M).put(30 * M));
        LiveFocus.S s = LiveFocus.at(f, t0 + 30 * M);
        assertEquals("break", s.phase); assertEquals(25 * M, s.workMs, 1);
        s = LiveFocus.at(f, t0 + 40 * M);
        assertEquals("work", s.phase); assertEquals(2, s.round); assertEquals(30 * M, s.workMs, 1);
        assertEquals(t0 + 100 * M, LiveFocus.eta(LiveFocus.at(f, t0)), 1);
        assertTrue(LiveFocus.at(f, t0 + 101 * M).finished);
    }

    @Test
    public void quickAddParsing() throws Exception {
        Calendar today = Calendar.getInstance(); today.set(2026, Calendar.DECEMBER, 14);
        JSONObject q = LiveFocus.parseQuick("英文單字 30分 12/20", today);
        assertEquals("英文單字", q.getString("title")); assertEquals(30, q.getInt("minutes")); assertEquals("2026-12-20", q.getString("due"));
        assertEquals("2027-01-05", LiveFocus.parseQuick("交報告 1/5", today).getString("due"));
        assertEquals("lang", LiveFocus.guessCat("英文單字")); assertEquals("code", LiveFocus.guessCat("Kibo 練習"));
    }

    @Test
    public void buttonsAgainstFakeFirestore() throws Exception {
        String url = System.getenv("PACE_FAKE_FS");
        assumeTrue(url != null);
        Fs fs = new Fs("p", "U1", "ID").at(url);
        String week = System.getenv("PACE_FAKE_WEEK");
        long now = System.currentTimeMillis();
        Calendar st = Calendar.getInstance(); st.setTimeInMillis(now - 20 * 60000);
        String start = String.format("%02d:%02d", st.get(Calendar.HOUR_OF_DAY), st.get(Calendar.MINUTE));
        int day = TodayData.dayIndex(Calendar.getInstance());

        assertTrue(LiveFocus.run(fs, new JSONObject().put("op", "addTask").put("title", "英文單字").put("minutes", 30).put("due", "2026-12-20"), now).startsWith("已加入"));
        String msg = LiveFocus.run(fs, new JSONObject().put("op", "start").put("id", "b1").put("week", week).put("name", "數學題目").put("minutes", 100).put("start", start).put("day", day), now);
        assertTrue(msg, msg.startsWith("開始專注"));
        JSONObject live = fs.data("live~state"); JSONObject f = live.getJSONObject("focus");
        assertEquals("b1", f.getString("id")); assertEquals(3, f.getJSONArray("plan").length());
        assertNotNull("the website's fields stay", live.optJSONObject("pomo"));
        assertEquals("note", live.getString("focusBy"));
        assertEquals("已暫停", LiveFocus.run(fs, new JSONObject().put("op", "pause"), now + 60000));
        assertTrue(fs.data("live~state").getJSONObject("focus").getDouble("paused") > 0);
        assertEquals("繼續專注", LiveFocus.run(fs, new JSONObject().put("op", "resume"), now + 120000));
        assertTrue(LiveFocus.run(fs, new JSONObject().put("op", "done"), now + 10 * 60000).startsWith("完成"));
        assertTrue(fs.data("live~state").isNull("focus"));
        JSONObject b1 = LiveFocus.block(fs.data("weeks~" + week), "b1");
        assertTrue(b1.getBoolean("done")); assertEquals(9, b1.getLong("actual")); assertEquals(1, b1.getJSONArray("focusDone").length());
        assertFalse(LiveFocus.run(fs, new JSONObject().put("op", "blockDone").put("week", week).put("id", "b2"), now).startsWith("找不到"));
    }
}
