package app.pace.planner;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

/**
 * Reads and writes the user's synced documents (users/{uid}/docs/{path with / as ~}, each { p, t, d, del }) over
 * Firestore REST, turning Firestore's typed values into plain JSON and back. Plain Java, so it can be unit-tested.
 */
public final class Fs {
    public String firestoreUrl = "https://firestore.googleapis.com/v1";
    private final String project, uid, idToken;

    public Fs(String project, String uid, String idToken) { this.project = project; this.uid = uid; this.idToken = idToken; }
    public Fs at(String url) { firestoreUrl = url; return this; }

    private String docUrl(String name) { return firestoreUrl + "/projects/" + project + "/databases/(default)/documents/users/" + uid + "/docs/" + name; }

    /** The document's fields as plain JSON ({ p, t, d, del }), or null when it does not exist. */
    public JSONObject get(String name) throws Exception {
        String json;
        try { json = http(docUrl(name), "GET", null, idToken); }
        catch (TodayData.HttpError e) { if (e.code == 404) return null; throw e; }
        JSONObject f = new JSONObject(json).optJSONObject("fields");
        return f == null ? null : (JSONObject) plain(new JSONObject().put("mapValue", new JSONObject().put("fields", f)));
    }
    /** The d part of a document, or null when missing or deleted. */
    public JSONObject data(String name) throws Exception {
        JSONObject doc = get(name);
        if (doc == null || doc.optBoolean("del", false)) return null;
        return doc.optJSONObject("d");
    }
    /** Writes fields; with a mask only those field paths change (dotted paths reach inside d). */
    public void patch(String name, JSONObject fields, String... mask) throws Exception {
        StringBuilder q = new StringBuilder();
        for (String m : mask) q.append(q.length() == 0 ? "?" : "&").append("updateMask.fieldPaths=").append(URLEncoder.encode(m, "UTF-8"));
        JSONObject f = ((JSONObject) value(fields)).getJSONObject("mapValue").getJSONObject("fields");
        http(docUrl(name) + q, "PATCH", new JSONObject().put("fields", f).toString(), idToken);
    }
    /** A whole synced document: { p, t: now, d, del: false }. */
    public void put(String name, String path, JSONObject d) throws Exception {
        patch(name, new JSONObject().put("p", path).put("t", System.currentTimeMillis()).put("d", d).put("del", false));
    }

    /* ---------- Firestore value ⇄ plain JSON ---------- */
    static Object plain(JSONObject v) throws Exception {
        if (v == null) return JSONObject.NULL;
        if (v.has("stringValue")) return v.getString("stringValue");
        if (v.has("booleanValue")) return v.getBoolean("booleanValue");
        if (v.has("integerValue")) return Long.parseLong(v.getString("integerValue"));
        if (v.has("doubleValue")) return v.getDouble("doubleValue");
        if (v.has("timestampValue")) return v.getString("timestampValue");
        if (v.has("arrayValue")) {
            JSONArray out = new JSONArray(), in = v.getJSONObject("arrayValue").optJSONArray("values");
            for (int i = 0; in != null && i < in.length(); i++) out.put(plain(in.getJSONObject(i)));
            return out;
        }
        if (v.has("mapValue")) {
            JSONObject out = new JSONObject(), in = v.getJSONObject("mapValue").optJSONObject("fields");
            if (in != null) for (Iterator<String> k = in.keys(); k.hasNext(); ) { String key = k.next(); out.put(key, plain(in.getJSONObject(key))); }
            return out;
        }
        return JSONObject.NULL;
    }
    static Object value(Object x) throws Exception {
        if (x == null || x == JSONObject.NULL) return new JSONObject().put("nullValue", JSONObject.NULL);
        if (x instanceof String) return new JSONObject().put("stringValue", x);
        if (x instanceof Boolean) return new JSONObject().put("booleanValue", x);
        if (x instanceof Integer || x instanceof Long) return new JSONObject().put("integerValue", String.valueOf(x));
        if (x instanceof Number) {
            double d = ((Number) x).doubleValue();
            if (d == Math.floor(d) && Math.abs(d) < 9e15) return new JSONObject().put("integerValue", String.valueOf((long) d));
            return new JSONObject().put("doubleValue", d);
        }
        if (x instanceof JSONArray) {
            JSONArray in = (JSONArray) x, out = new JSONArray();
            for (int i = 0; i < in.length(); i++) out.put(value(in.get(i)));
            return new JSONObject().put("arrayValue", new JSONObject().put("values", out));
        }
        if (x instanceof JSONObject) {
            JSONObject in = (JSONObject) x, out = new JSONObject();
            for (Iterator<String> k = in.keys(); k.hasNext(); ) { String key = k.next(); out.put(key, value(in.get(key))); }
            return new JSONObject().put("mapValue", new JSONObject().put("fields", out));
        }
        return new JSONObject().put("stringValue", String.valueOf(x));
    }

    /* ---------- http (PATCH goes as POST with an override header: HttpURLConnection has no PATCH) ---------- */
    static String http(String url, String method, String json, String bearer) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(15000);
        if ("PATCH".equals(method)) { c.setRequestMethod("POST"); c.setRequestProperty("X-HTTP-Method-Override", "PATCH"); }
        else c.setRequestMethod(method);
        if (bearer != null) c.setRequestProperty("Authorization", "Bearer " + bearer);
        if (json != null) {
            c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream o = c.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
        }
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        if (in != null) { byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0) buf.write(b, 0, n); in.close(); }
        String body = buf.toString("UTF-8");
        if (code >= 400) throw new TodayData.HttpError(code, body);
        return body;
    }
}
