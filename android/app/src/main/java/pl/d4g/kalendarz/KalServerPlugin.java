package pl.d4g.kalendarz;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.util.Log;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

/**
 * Mini serwer WWW w telefonie: zarządzanie kalendarzem z komputera w tej samej sieci Wi-Fi.
 *
 *  GET  /…            pliki aplikacji (assets/public) – strona ustawień jak na kalendarz.d4g.pl
 *  ANY  /api/…        przekazywane do WebView (apk/local-api.js liczy odpowiedź na telefonie)
 *
 * Dostęp do /api tylko z PIN-em (nagłówek X-Device-Token), PIN widać w ustawieniach na telefonie.
 * Serwer działa tylko, gdy użytkownik go włączy (stan zapamiętany – wstaje razem z aplikacją).
 */
@CapacitorPlugin(name = "KalServer")
public class KalServerPlugin extends Plugin {

    private static final String TAG = "KalServer";
    private static final String PREFS = "kal_server";
    private static final int DEFAULT_PORT = 8080;
    private static final int MAX_BODY = 2 * 1024 * 1024;
    private static final int MAX_FAILS = 10;           // błędnych PIN-ów w oknie …
    private static final long FAIL_WINDOW_MS = 10 * 60 * 1000;  // … 10 minut

    private ServerSocket server;
    private ExecutorService pool;
    private volatile int port = DEFAULT_PORT;
    private final SecureRandom random = new SecureRandom();
    private final AtomicInteger seq = new AtomicInteger();
    private final Map<Integer, Pending> pending = new ConcurrentHashMap<>();
    private final List<Long> fails = Collections.synchronizedList(new ArrayList<>());

    private static class Pending {
        final CountDownLatch done = new CountDownLatch(1);
        int status = 504;
        String body = "{\"message\":\"Telefon nie odpowiedział.\"}";
    }

    // ───────────────────────── stan i metody dla JS ─────────────────────────

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private String pin() {
        String p = prefs().getString("pin", "");
        if (p.isEmpty()) {
            p = newPin();
            prefs().edit().putString("pin", p).apply();
        }
        return p;
    }

    private String newPin() {
        return String.format(Locale.ROOT, "%06d", random.nextInt(1000000));
    }

    @Override
    public void load() {
        if (prefs().getBoolean("enabled", false)) {
            try {
                startServer(prefs().getInt("port", DEFAULT_PORT));
            } catch (IOException e) {
                Log.w(TAG, "Nie udało się uruchomić serwera: " + e);
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopServer();
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(info());
    }

    @PluginMethod
    public void start(PluginCall call) {
        int p = call.getInt("port", prefs().getInt("port", DEFAULT_PORT));
        try {
            startServer(p);
            prefs().edit().putBoolean("enabled", true).putInt("port", p).apply();
            call.resolve(info());
        } catch (IOException e) {
            call.reject("Nie udało się uruchomić serwera na porcie " + p + ": " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopServer();
        prefs().edit().putBoolean("enabled", false).apply();
        call.resolve(info());
    }

    @PluginMethod
    public void newPin(PluginCall call) {
        prefs().edit().putString("pin", newPin()).apply();
        call.resolve(info());
    }

    /** Odpowiedź z WebView na przekazane zapytanie /api. */
    @PluginMethod
    public void respond(PluginCall call) {
        Integer id = call.getInt("id");
        Pending p = id == null ? null : pending.get(id);
        if (p != null) {
            p.status = call.getInt("status", 200);
            p.body = call.getString("body", "{}");
            p.done.countDown();
        }
        call.resolve();
    }

    private JSObject info() {
        JSObject o = new JSObject();
        boolean running = server != null && !server.isClosed();
        o.put("running", running);
        o.put("port", port);
        o.put("pin", pin());
        o.put("ip", localIp());
        String ip = localIp();
        o.put("url", ip == null ? null : "http://" + ip + ":" + port);
        return o;
    }

    private static String localIp() {
        String fallback = null;
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress()) continue;
                    String ip = a.getHostAddress();
                    String name = ni.getName().toLowerCase(Locale.ROOT);
                    if (name.startsWith("wlan") || name.startsWith("eth") || name.startsWith("ap")) return ip;
                    if (fallback == null && a.isSiteLocalAddress()) fallback = ip;
                }
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    // ───────────────────────── serwer ─────────────────────────

    private synchronized void startServer(int p) throws IOException {
        if (server != null && !server.isClosed() && port == p) return;
        stopServer();
        ServerSocket s = new ServerSocket();
        s.setReuseAddress(true);
        s.bind(new InetSocketAddress(p));
        server = s;
        port = p;
        pool = Executors.newFixedThreadPool(6);
        Thread t = new Thread(() -> acceptLoop(s), "KalServer");
        t.setDaemon(true);
        t.start();
        Log.i(TAG, "Serwer działa na porcie " + p);
    }

    private synchronized void stopServer() {
        if (server != null) {
            try { server.close(); } catch (IOException ignored) { }
            server = null;
        }
        if (pool != null) {
            pool.shutdownNow();
            pool = null;
        }
    }

    private void acceptLoop(ServerSocket s) {
        while (!s.isClosed()) {
            try {
                Socket c = s.accept();
                c.setSoTimeout(20000);
                ExecutorService ex = pool;
                if (ex == null) { c.close(); break; }
                ex.execute(() -> handle(c));
            } catch (IOException e) {
                if (!s.isClosed()) Log.w(TAG, "accept: " + e);
            } catch (Exception e) {
                Log.w(TAG, "accept: " + e);
            }
        }
    }

    private void handle(Socket c) {
        try (Socket sock = c) {
            InputStream in = new BufferedInputStream(sock.getInputStream());
            OutputStream out = sock.getOutputStream();
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) { send(out, 400, "text/plain", bytes("Bad request"), null); return; }
            String method = parts[0].toUpperCase(Locale.ROOT);
            String target = parts[1];
            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                int i = line.indexOf(':');
                if (i > 0) headers.put(line.substring(0, i).trim().toLowerCase(Locale.ROOT), line.substring(i + 1).trim());
            }
            byte[] body = new byte[0];
            if (headers.containsKey("content-length")) {
                int len = Integer.parseInt(headers.get("content-length"));
                if (len > MAX_BODY) { send(out, 413, "application/json", bytes("{\"message\":\"Za duże dane.\"}"), null); return; }
                body = readN(in, len);
            }
            String path = target.split("\\?", 2)[0];
            if (path.startsWith("/api/")) api(out, method, target, headers, body);
            else if ("GET".equals(method) || "HEAD".equals(method)) file(out, path);
            else send(out, 405, "text/plain", bytes("Method not allowed"), null);
        } catch (Exception e) {
            Log.w(TAG, "zapytanie: " + e);
        }
    }

    // ---- /api → WebView ----

    private void api(OutputStream out, String method, String target, Map<String, String> headers, byte[] body) throws IOException {
        if (tooManyFails()) {
            send(out, 429, "application/json", bytes("{\"error\":\"limit\",\"message\":\"Za dużo błędnych PIN-ów – odczekaj 10 minut.\"}"), null);
            return;
        }
        String token = headers.getOrDefault("x-device-token", "");
        if (!MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8), pin().getBytes(StandardCharsets.UTF_8))) {
            if (!token.isEmpty()) fails.add(System.currentTimeMillis());
            send(out, 401, "application/json", bytes("{\"error\":\"pin\",\"message\":\"Podaj PIN z telefonu.\"}"), null);
            return;
        }
        if (!"GET".equals(method) && !String.valueOf(headers.get("content-type")).startsWith("application/json")) {
            send(out, 415, "application/json", bytes("{\"message\":\"Wymagany JSON.\"}"), null);  // ochrona przed CSRF
            return;
        }
        int id = seq.incrementAndGet();
        Pending p = new Pending();
        pending.put(id, p);
        String js = "window.KalRemote ? KalRemote.handle(" + id + "," + JSONObject.quote(method) + "," +
            JSONObject.quote(target) + "," + JSONObject.quote(new String(body, StandardCharsets.UTF_8)) + ")" +
            " : Capacitor.nativePromise('KalServer','respond',{id:" + id + ",status:503,body:" +
            JSONObject.quote("{\"message\":\"Otwórz kalendarz na telefonie.\"}") + "})";
        WebView wv = getBridge().getWebView();
        wv.post(() -> wv.evaluateJavascript(js, null));
        try {
            p.done.await(40, TimeUnit.SECONDS);
        } catch (InterruptedException ignored) {
        } finally {
            pending.remove(id);
        }
        send(out, p.status, "application/json; charset=utf-8", bytes(p.body), null);
    }

    private boolean tooManyFails() {
        long now = System.currentTimeMillis();
        synchronized (fails) {
            fails.removeIf(t -> now - t > FAIL_WINDOW_MS);
            return fails.size() >= MAX_FAILS;
        }
    }

    // ---- pliki aplikacji ----

    private void file(OutputStream out, String path) throws IOException {
        path = URLDecoder.decode(path, "UTF-8");
        if ("/".equals(path)) {
            send(out, 302, "text/plain", bytes(""), "Location: /ustawienia.html");
            return;
        }
        String name = path.substring(1);
        if (name.contains("..") || name.contains("/") || name.contains("\\") || name.isEmpty()) {
            send(out, 404, "text/plain", bytes("Not found"), null);
            return;
        }
        AssetManager am = getContext().getAssets();
        byte[] data;
        try (InputStream in = am.open("public/" + name)) {
            data = readAll(in);
        } catch (IOException e) {
            send(out, 404, "text/plain", bytes("Not found"), null);
            return;
        }
        if (name.endsWith(".html")) {
            // na komputerze: zamiast „serwera w telefonie” zapytania idą przez sieć do telefonu
            String html = new String(data, StandardCharsets.UTF_8)
                .replace("<script src=\"local-api.js\"></script>", "<script src=\"remote.js\"></script>")
                .replace("<script src=\"remote-admin.js\"></script>", "");
            data = bytes(html);
        }
        send(out, 200, mime(name), data, "Cache-Control: no-cache");
    }

    private static String mime(String n) {
        if (n.endsWith(".html")) return "text/html; charset=utf-8";
        if (n.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".md")) return "text/markdown; charset=utf-8";
        return "application/octet-stream";
    }

    // ---- HTTP ----

    private static void send(OutputStream out, int status, String type, byte[] body, String extraHeader) throws IOException {
        StringBuilder h = new StringBuilder();
        h.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
        h.append("Content-Type: ").append(type).append("\r\n");
        h.append("Content-Length: ").append(body.length).append("\r\n");
        h.append("X-Content-Type-Options: nosniff\r\n");
        h.append("Referrer-Policy: no-referrer\r\n");
        h.append("Connection: close\r\n");
        if (extraHeader != null) h.append(extraHeader).append("\r\n");
        h.append("\r\n");
        out.write(h.toString().getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }

    private static String reason(int s) {
        switch (s) {
            case 200: return "OK";
            case 302: return "Found";
            case 400: return "Bad Request";
            case 401: return "Unauthorized";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 413: return "Payload Too Large";
            case 415: return "Unsupported Media Type";
            case 429: return "Too Many Requests";
            case 503: return "Service Unavailable";
            default: return "Status";
        }
    }

    private static byte[] bytes(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
            if (b.size() > 8192) throw new IOException("za długa linia");
        }
        if (c == -1 && b.size() == 0) return null;
        return b.toString("UTF-8");
    }

    private static byte[] readN(InputStream in, int n) throws IOException {
        byte[] buf = new byte[n];
        int off = 0;
        while (off < n) {
            int r = in.read(buf, off, n - off);
            if (r < 0) break;
            off += r;
        }
        return buf;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int r;
        while ((r = in.read(buf)) > 0) b.write(buf, 0, r);
        return b.toByteArray();
    }
}
