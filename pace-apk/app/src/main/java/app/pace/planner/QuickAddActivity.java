package app.pace.planner;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.Calendar;

/**
 * The widget's 「＋ 新增」: a small card over the home screen. Type 「英文單字 30分 12/20」, pick 任務 or 目標, press 加入.
 * A widget itself cannot hold a text box, so this opens on top and closes again.
 */
public class QuickAddActivity extends Activity {
    private boolean goal = false;
    private TextView taskBtn, goalBtn;
    private int accent, fg;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        int[] pal = PaceTodayWidget.palette(this);   // { bg, fg, sub, accent, onAccent, dark }
        accent = pal[3]; fg = pal[1];
        LinearLayout card = new LinearLayout(this); card.setOrientation(LinearLayout.VERTICAL);
        int p = dp(18); card.setPadding(p, p, p, dp(14));
        GradientDrawable bg = new GradientDrawable(); bg.setColor(pal[0]); bg.setCornerRadius(dp(22)); card.setBackground(bg);

        TextView title = new TextView(this); title.setText(R.string.w_add_title); title.setTextColor(fg); title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17); title.setTypeface(null, android.graphics.Typeface.BOLD);
        card.addView(title);

        LinearLayout modes = new LinearLayout(this); modes.setPadding(0, dp(12), 0, dp(10));
        taskBtn = chip(getString(R.string.w_task)); goalBtn = chip(getString(R.string.w_goal));
        taskBtn.setOnClickListener(v -> { goal = false; paintModes(); });
        goalBtn.setOnClickListener(v -> { goal = true; paintModes(); });
        modes.addView(taskBtn); LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT); gap.setMarginStart(dp(8)); modes.addView(goalBtn, gap);
        card.addView(modes);

        EditText input = new EditText(this); input.setHint(R.string.w_add_hint); input.setSingleLine(true); input.setTextColor(fg); input.setHintTextColor(pal[2]);
        input.setInputType(InputType.TYPE_CLASS_TEXT); input.setImeOptions(EditorInfo.IME_ACTION_DONE);
        GradientDrawable ib = new GradientDrawable(); ib.setColor((pal[5] == 1 ? 0x22FFFFFF : 0x10000000)); ib.setCornerRadius(dp(12)); input.setBackground(ib); input.setPadding(dp(12), dp(10), dp(12), dp(10));
        card.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout acts = new LinearLayout(this); acts.setGravity(Gravity.END); acts.setPadding(0, dp(14), 0, 0);
        TextView cancel = button(getString(R.string.w_cancel), Color.TRANSPARENT, accent); cancel.setOnClickListener(v -> finish());
        TextView go = button(getString(R.string.w_add_go), accent, pal[4]);
        acts.addView(cancel); LinearLayout.LayoutParams g2 = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT); g2.setMarginStart(dp(8)); acts.addView(go, g2);
        card.addView(acts);

        Runnable submit = () -> {
            String text = input.getText().toString().trim(); if (text.isEmpty()) return;
            go.setEnabled(false); go.setText(R.string.w_working);
            final boolean asGoal = goal;
            new Thread(() -> {
                String msg;
                try {
                    JSONObject q = LiveFocus.parseQuick(text, Calendar.getInstance());
                    if (q.getString("title").isEmpty()) return;
                    q.put("op", asGoal ? "addGoal" : "addTask");
                    Fs fs = PaceTodayWidget.fs(getApplicationContext());
                    msg = fs == null ? getString(R.string.w_need_link) : LiveFocus.run(fs, q, System.currentTimeMillis());
                    if (fs != null) PaceTodayWidget.requestRefresh(getApplicationContext());
                } catch (Exception e) { msg = getString(R.string.w_failed); }
                final String m = msg;
                new Handler(Looper.getMainLooper()).post(() -> { Toast.makeText(getApplicationContext(), m, Toast.LENGTH_SHORT).show(); finish(); });
            }).start();
        };
        go.setOnClickListener(v -> submit.run());
        input.setOnEditorActionListener((v, id, ev) -> { if (id == EditorInfo.IME_ACTION_DONE || (ev != null && ev.getKeyCode() == KeyEvent.KEYCODE_ENTER)) { submit.run(); return true; } return false; });

        LinearLayout root = new LinearLayout(this); root.setGravity(Gravity.CENTER); root.setPadding(dp(20), dp(20), dp(20), dp(20));
        root.addView(card, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.setOnClickListener(v -> finish()); card.setOnClickListener(v -> { });
        setContentView(root);
        paintModes();
        input.requestFocus();
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    private void paintModes() {
        for (TextView t : new TextView[] { taskBtn, goalBtn }) {
            boolean on = (t == goalBtn) == goal;
            GradientDrawable d = new GradientDrawable(); d.setCornerRadius(dp(10)); d.setColor(on ? accent : (accent & 0x00FFFFFF) | 0x22000000);
            t.setBackground(d); t.setTextColor(on ? PaceTodayWidget.palette(this)[4] : accent);
        }
    }
    private TextView chip(String s) { TextView t = new TextView(this); t.setText(s); t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13); t.setTypeface(null, android.graphics.Typeface.BOLD); t.setPadding(dp(14), dp(7), dp(14), dp(7)); return t; }
    private TextView button(String s, int bgColor, int textColor) {
        TextView t = chip(s); GradientDrawable d = new GradientDrawable(); d.setCornerRadius(dp(12)); d.setColor(bgColor); t.setBackground(d); t.setTextColor(textColor); t.setPadding(dp(18), dp(10), dp(18), dp(10)); return t;
    }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
