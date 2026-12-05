package pl.d4g.kalendarz;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.SocketFactory;

/**
 * Poprawki opisu strumienia (SDP) z tanich kamer, których Media3 nie przyjmuje.
 *
 * Najczęstszy przypadek: kamera wysyła „sprop-parameter-sets=(null)” (bez SPS/PPS H.264), a Media3 wymaga
 * ich w SDP. Wtedy pobieramy SPS/PPS z samego strumienia (osobne krótkie połączenie – {@link #probe})
 * i wpisujemy je do SDP. Do tego „a=range:npt=0-8” (kamera udaje 8-sekundowe nagranie) → „npt=0-”.
 *
 * Działa przez własną {@link SocketFactory} dla RtspMediaSource: gniazdo łączy się z kamerą normalnie,
 * a strumień wejściowy podmienia tylko odpowiedź z SDP (DESCRIBE), potem przepuszcza wszystko bez zmian.
 * Czysta Java (bez Androida), żeby dało się to sprawdzić na komputerze.
 */
public final class RtspSdpFix {

    private RtspSdpFix() {}

    /** url kamery → "SPS,PPS" w base64 */
    private static final Map<String, String> SPROP = new ConcurrentHashMap<>();
    public static volatile String lastLog = "";

    private static void log(String s) { lastLog = s; }

    public static SocketFactory factory(String url) { return new Factory(url); }

    // ───────────────────────── gniazdo z poprawką ─────────────────────────

    private static final class Factory extends SocketFactory {
        final String url;
        Factory(String url) { this.url = url; }

        @Override public Socket createSocket() { return new FixSocket(url); }
        @Override public Socket createSocket(String host, int port) throws IOException {
            Socket s = new FixSocket(url);
            s.connect(new InetSocketAddress(host, port), 8000);
            return s;
        }
        @Override public Socket createSocket(String host, int port, InetAddress la, int lp) throws IOException {
            Socket s = new FixSocket(url);
            s.bind(new InetSocketAddress(la, lp));
            s.connect(new InetSocketAddress(host, port), 8000);
            return s;
        }
        @Override public Socket createSocket(InetAddress host, int port) throws IOException {
            Socket s = new FixSocket(url);
            s.connect(new InetSocketAddress(host, port), 8000);
            return s;
        }
        @Override public Socket createSocket(InetAddress host, int port, InetAddress la, int lp) throws IOException {
            Socket s = new FixSocket(url);
            s.bind(new InetSocketAddress(la, lp));
            s.connect(new InetSocketAddress(host, port), 8000);
            return s;
        }
    }

    private static final class FixSocket extends Socket {
        final String url;
        FixStream in;
        FixSocket(String url) { this.url = url; }

        @Override public synchronized InputStream getInputStream() throws IOException {
            if (in == null) in = new FixStream(super.getInputStream(), url);
            return in;
        }
    }

    /**
     * Czyta to, co przychodzi z kamery: odpowiedzi RTSP (tę z SDP poprawia) i ramki RTP '$'.
     * W ramkach H.264 przepakowuje „sklejone” klatki kluczowe: część kamer wysyła SPS+PPS+IDR
     * (ze startcode'ami w środku) jako jeden fragment FU-A typu SPS – Media3 nie widzi wtedy klatki
     * kluczowej (IDR) i odrzuca cały obraz. Rozdzielamy to na osobne NAL-e; numery sekwencji
     * na kanale H.264 są nadawane od nowa po kolei.
     */
    private static final class FixStream extends InputStream {
        final InputStream src;
        final String url;
        int h264Pt = -1;
        byte[] buf = new byte[0];
        int pos = 0;
        // stan kanału H.264
        int seqOut = -1;
        ByteArrayOutputStream fu;   // zbierany „sklejony” NAL
        long fuTs;
        ByteArrayOutputStream outFrames;

        FixStream(InputStream src, String url) { this.src = new java.io.BufferedInputStream(src, 65536); this.url = url; }

        private boolean fill() throws IOException {
            while (pos >= buf.length) {
                int b = src.read();
                if (b < 0) return false;
                if (b == '$') {
                    int ch = src.read();
                    int hi = src.read(), lo = src.read();
                    if (ch < 0 || lo < 0) return false;
                    byte[] pk = readN(src, (hi << 8) | lo);
                    outFrames = new ByteArrayOutputStream();
                    rtp(ch, pk);
                    buf = outFrames.toByteArray(); pos = 0;
                    continue;
                }
                buf = message(b); pos = 0;
            }
            return true;
        }

        private byte[] message(int first) throws IOException {
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            head.write(first);
            int n = 1;
            if (first != '\n') while (true) {  // nagłówki do pustej linii
                int c = src.read();
                if (c < 0) break;
                head.write(c);
                if (head.size() > 65536) break;
                if (c == '\n') {
                    if (n == 0) break;
                    n = 0;
                } else if (c != '\r') n++;
            }
            String h = new String(head.toByteArray(), StandardCharsets.ISO_8859_1);
            int len = 0;
            Matcher m = Pattern.compile("(?im)^content-length:\\s*(\\d+)").matcher(h);
            if (m.find()) len = Integer.parseInt(m.group(1));
            byte[] body = readN(src, len);
            String text = new String(body, StandardCharsets.UTF_8);
            if (len > 0 && text.contains("m=video")) {
                String fixed = fixSdp(text, url);
                Matcher pm = Pattern.compile("(?im)^a=rtpmap:(\\d+)\\s+H264/").matcher(fixed);
                if (pm.find()) h264Pt = Integer.parseInt(pm.group(1));
                if (!fixed.equals(text)) {
                    body = fixed.getBytes(StandardCharsets.UTF_8);
                    h = h.replaceFirst("(?im)^(content-length:\\s*)\\d+", "$1" + body.length);
                }
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            out.write(h.getBytes(StandardCharsets.ISO_8859_1));
            out.write(body);
            return out.toByteArray();
        }

        private void frame(int ch, byte[] pk) {
            outFrames.write('$');
            outFrames.write(ch);
            outFrames.write(pk.length >> 8);
            outFrames.write(pk.length & 0xff);
            outFrames.write(pk, 0, pk.length);
        }

        private void emit(int ch, boolean marker, int pt, long ts, byte[] ssrc, byte[] pay, int off, int len) {
            byte[] pk = new byte[12 + len];
            pk[0] = (byte) 0x80;
            pk[1] = (byte) ((marker ? 0x80 : 0) | pt);
            pk[2] = (byte) (seqOut >> 8); pk[3] = (byte) seqOut;
            seqOut = (seqOut + 1) & 0xffff;
            pk[4] = (byte) (ts >> 24); pk[5] = (byte) (ts >> 16); pk[6] = (byte) (ts >> 8); pk[7] = (byte) ts;
            System.arraycopy(ssrc, 0, pk, 8, 4);
            System.arraycopy(pay, off, pk, 12, len);
            frame(ch, pk);
        }

        private void rtp(int ch, byte[] pk) {
            if (h264Pt < 0 || pk.length < 13 || (pk[0] & 0xc0) != 0x80 || (pk[1] & 0x7f) != h264Pt) { frame(ch, pk); return; }
            int cc = pk[0] & 0x0f;
            int off = 12 + 4 * cc;
            if ((pk[0] & 0x10) != 0 && pk.length >= off + 4) off += 4 + 4 * (((pk[off + 2] & 0xff) << 8) | (pk[off + 3] & 0xff));
            int stop = pk.length;
            if ((pk[0] & 0x20) != 0) stop -= pk[pk.length - 1] & 0xff;
            if (off >= stop) return;
            if (seqOut < 0) seqOut = ((pk[2] & 0xff) << 8) | (pk[3] & 0xff);
            boolean marker = (pk[1] & 0x80) != 0;
            int pt = pk[1] & 0x7f;
            long ts = ((pk[4] & 0xffL) << 24) | ((pk[5] & 0xff) << 16) | ((pk[6] & 0xff) << 8) | (pk[7] & 0xff);
            byte[] ssrc = java.util.Arrays.copyOfRange(pk, 8, 12);
            int t = pk[off] & 0x1f;
            if (t == 28 && off + 1 < stop) {
                int fh = pk[off + 1] & 0xff, nt = fh & 0x1f;
                boolean s = (fh & 0x80) != 0, e = (fh & 0x40) != 0;
                if (s && (nt == 7 || nt == 8)) {  // początek „sklejonego” NAL-a
                    fu = new ByteArrayOutputStream();
                    fu.write((pk[off] & 0xe0) | nt);
                    fuTs = ts;
                } else if (s) fu = null;
                if (fu != null) {
                    if (ts != fuTs) fu = null;
                    else {
                        fu.write(pk, off + 2, stop - off - 2);
                        if (e) { split(ch, marker, pt, ts, ssrc, fu.toByteArray()); fu = null; }
                        return;
                    }
                }
            } else fu = null;
            emit(ch, marker, pt, ts, ssrc, pk, off, stop - off);
        }

        /** Osobne NAL-e: małe w całości, duże jako FU-A po 1398 B. */
        private void split(int ch, boolean marker, int pt, long ts, byte[] ssrc, byte[] all) {
            List<byte[]> nals = new ArrayList<>();
            for (byte[] x : splitAnnexB(all)) if (x.length > 0) nals.add(x);
            for (int k = 0; k < nals.size(); k++) {
                byte[] nal = nals.get(k);
                boolean last = k == nals.size() - 1;
                if (nal.length <= 1400) { emit(ch, marker && last, pt, ts, ssrc, nal, 0, nal.length); continue; }
                int nri = nal[0] & 0x60, nt = nal[0] & 0x1f;
                for (int i = 1; i < nal.length; i += 1398) {
                    int n = Math.min(1398, nal.length - i);
                    byte[] p = new byte[n + 2];
                    p[0] = (byte) (nri | 28);
                    p[1] = (byte) ((i == 1 ? 0x80 : 0) | (i + n >= nal.length ? 0x40 : 0) | nt);
                    System.arraycopy(nal, i, p, 2, n);
                    emit(ch, marker && last && i + n >= nal.length, pt, ts, ssrc, p, 0, p.length);
                }
            }
        }

        @Override public int read() throws IOException {
            if (!fill()) return -1;
            return buf[pos++] & 0xff;
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            if (!fill()) return -1;
            int k = Math.min(len, buf.length - pos);
            System.arraycopy(buf, pos, b, off, k);
            pos += k;
            return k;
        }

        @Override public int available() { return buf.length - pos; }

        @Override public void close() throws IOException { src.close(); }
    }

    private static byte[] readN(InputStream in, int n) throws IOException {
        byte[] b = new byte[Math.max(0, Math.min(n, 1 << 20))];
        int got = 0;
        while (got < b.length) {
            int r = in.read(b, got, b.length - got);
            if (r < 0) break;
            got += r;
        }
        return got == b.length ? b : java.util.Arrays.copyOf(b, got);
    }

    // ───────────────────────── poprawka SDP ─────────────────────────

    static boolean validSprop(String v) {
        if (v == null) return false;
        String[] p = v.split(",");
        if (p.length != 2) return false;
        try {
            for (String x : p) if (Base64.getDecoder().decode(x.trim()).length == 0) return false;
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    public static String fixSdp(String sdp, String url) {
        String[] lines = sdp.split("\r?\n");
        List<String> out = new ArrayList<>();
        // ładunki H.264 w sekcjach video
        Map<String, Boolean> h264 = new HashMap<>();
        boolean video = false;
        for (String l : lines) {
            if (l.startsWith("m=")) video = l.startsWith("m=video");
            Matcher m = Pattern.compile("^a=rtpmap:(\\d+)\\s+H264/", Pattern.CASE_INSENSITIVE).matcher(l);
            if (video && m.find()) h264.put(m.group(1), Boolean.TRUE);
        }
        boolean hasFmtp = false;
        for (String l : lines) {
            Matcher m = Pattern.compile("^a=fmtp:(\\d+)\\s+(.*)$").matcher(l);
            if (m.find() && h264.containsKey(m.group(1))) hasFmtp = true;
        }
        String pt = h264.isEmpty() ? null : h264.keySet().iterator().next();
        video = false;
        boolean skip = false;
        for (String l : lines) {
            if (l.startsWith("m=")) {
                // brak fmtp w poprzedniej sekcji video – dopisz przed nową sekcją
                if (video && !hasFmtp && pt != null) { addFmtp(out, pt, "packetization-mode=1", url); hasFmtp = true; }
                video = l.startsWith("m=video");
                // dźwięk i tak jest wyciszony, a część kamer go nie wysyła (odtwarzacz czekałby w nieskończoność)
                skip = !video && pt != null;
            }
            if (skip) continue;
            if (l.matches("(?i)^a=range:npt=[^-]*-\\s*[0-9.]+\\s*$")) {  // „nagranie” o stałej długości → na żywo
                out.add("a=range:npt=0-");
                continue;
            }
            Matcher m = Pattern.compile("^a=fmtp:(\\d+)\\s+(.*)$").matcher(l);
            if (m.find() && h264.containsKey(m.group(1))) {
                String[] params = m.group(2).split(";");
                List<String> keep = new ArrayList<>();
                String sprop = null;
                for (String p : params) {
                    String t = p.trim();
                    if (t.isEmpty()) continue;
                    if (t.toLowerCase(Locale.ROOT).startsWith("sprop-parameter-sets=")) sprop = t.substring(21);
                    else keep.add(t);
                }
                if (validSprop(sprop)) { out.add(l); continue; }
                String got = probeCached(url);
                if (got.isEmpty()) { out.add(l); continue; }
                keep.add("sprop-parameter-sets=" + got);
                out.add("a=fmtp:" + m.group(1) + " " + String.join(";", keep));
                continue;
            }
            out.add(l);
        }
        if (video && !hasFmtp && pt != null) addFmtp(out, pt, "packetization-mode=1", url);
        return String.join("\r\n", out) + "\r\n";
    }

    private static void addFmtp(List<String> out, String pt, String params, String url) {
        String got = probeCached(url);
        if (!got.isEmpty()) out.add("a=fmtp:" + pt + " " + params + ";sprop-parameter-sets=" + got);
    }

    static String probeCached(String url) {
        String v = SPROP.get(url);
        if (v != null) return v;
        try {
            v = probe(url, 8000);
        } catch (Exception e) {
            log("probe: " + e);
            v = null;
        }
        if (v == null) return "";  // nie zapamiętuj porażki – przy następnej próbie połączenia spróbuje znowu
        SPROP.put(url, v);
        return v;
    }

    // ───────────────────────── SPS/PPS ze strumienia ─────────────────────────

    /** Krótkie połączenie z kamerą (RTSP przez TCP): DESCRIBE, SETUP video, PLAY i czekanie na SPS i PPS. */
    public static String probe(String url, int maxMs) throws Exception {
        URI u = new URI(url);
        String host = u.getHost();
        int port = u.getPort() > 0 ? u.getPort() : 554;
        String user = "", pass = "";
        if (u.getRawUserInfo() != null) {
            String[] up = u.getRawUserInfo().split(":", 2);
            user = URLDecoder.decode(up[0], "UTF-8");
            pass = up.length > 1 ? URLDecoder.decode(up[1], "UTF-8") : "";
        }
        String base = "rtsp://" + host + (u.getPort() > 0 ? ":" + u.getPort() : "") + (u.getRawPath() == null || u.getRawPath().isEmpty() ? "/" : u.getRawPath())
            + (u.getRawQuery() != null ? "?" + u.getRawQuery() : "");
        long end = System.currentTimeMillis() + maxMs;
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(host, port), 5000);
            s.setSoTimeout(Math.min(maxMs, 5000));
            Rtsp r = new Rtsp(s, user, pass);
            Resp d = r.req("DESCRIBE", base, "Accept: application/sdp\r\n");
            if (d.code != 200) throw new IOException("DESCRIBE " + d.code);
            String sdp = new String(d.body, StandardCharsets.UTF_8);
            String cbase = d.header("content-base");
            if (cbase == null) cbase = d.header("content-location");
            if (cbase == null) cbase = base;
            // sekcja video i jej a=control
            String control = null;
            boolean video = false;
            for (String l : sdp.split("\r?\n")) {
                if (l.startsWith("m=")) video = l.startsWith("m=video");
                if (video && l.startsWith("a=control:")) { control = l.substring(10).trim(); break; }
            }
            String track = control == null || control.equals("*") ? cbase
                : control.matches("(?i)^rtsps?://.*") ? control
                : cbase + (cbase.endsWith("/") ? "" : "/") + control;
            Resp st = r.req("SETUP", track, "Transport: RTP/AVP/TCP;unicast;interleaved=0-1\r\n");
            if (st.code != 200) throw new IOException("SETUP " + st.code);
            String session = st.header("session");
            if (session != null) session = session.split(";")[0].trim();
            String sh = session != null ? "Session: " + session + "\r\n" : "";
            Resp pl = r.req("PLAY", cbase, sh + "Range: npt=0.000-\r\n");
            if (pl.code != 200) throw new IOException("PLAY " + pl.code);

            byte[] sps = null, pps = null;
            ByteArrayOutputStream fu = null;
            int fuType = 0;
            InputStream in = r.in;
            while ((sps == null || pps == null) && System.currentTimeMillis() < end) {
                int b = in.read();
                if (b < 0) break;
                if (b != '$') { r.skipMessage(b); continue; }
                int ch = in.read();
                int len = (in.read() << 8) | in.read();
                byte[] pk = readN(in, len);
                if (ch != 0 || pk.length < 13) continue;
                int cc = pk[0] & 0x0f;
                int off = 12 + 4 * cc;
                if ((pk[0] & 0x10) != 0 && pk.length >= off + 4) off += 4 + 4 * (((pk[off + 2] & 0xff) << 8) | (pk[off + 3] & 0xff));
                int stop = pk.length;
                if ((pk[0] & 0x20) != 0) stop -= pk[pk.length - 1] & 0xff;
                if (off >= stop) continue;
                int t = pk[off] & 0x1f;
                List<byte[]> nals = new ArrayList<>();
                if (t >= 1 && t <= 23) nals.add(java.util.Arrays.copyOfRange(pk, off, stop));
                else if (t == 24) {  // STAP-A
                    int i = off + 1;
                    while (i + 2 <= stop) {
                        int n = ((pk[i] & 0xff) << 8) | (pk[i + 1] & 0xff);
                        i += 2;
                        if (n <= 0 || i + n > stop) break;
                        nals.add(java.util.Arrays.copyOfRange(pk, i, i + n));
                        i += n;
                    }
                } else if (t == 28 && off + 1 < stop) {  // FU-A
                    int fh = pk[off + 1] & 0xff;
                    int nt = fh & 0x1f;
                    if ((fh & 0x80) != 0) {
                        fu = (nt == 7 || nt == 8) ? new ByteArrayOutputStream() : null;
                        fuType = nt;
                        if (fu != null) fu.write((pk[off] & 0xe0) | nt);
                    }
                    if (fu != null && nt == fuType) {
                        fu.write(pk, off + 2, stop - off - 2);
                        if ((fh & 0x40) != 0) { nals.add(fu.toByteArray()); fu = null; }
                    }
                }
                // niektóre kamery wkładają SPS+PPS+IDR (ze startcode'ami) w jeden NAL – rozdziel
                List<byte[]> parts = new ArrayList<>();
                for (byte[] nal : nals) parts.addAll(splitAnnexB(nal));
                for (byte[] nal : parts) {
                    if (nal.length == 0) continue;
                    int nt = nal[0] & 0x1f;
                    if (nt == 7 && sps == null) sps = nal;
                    if (nt == 8 && pps == null) pps = nal;
                }
            }
            try { r.send("TEARDOWN", cbase, sh); } catch (Exception ignored) {}
            if (sps == null || pps == null) { log("probe: brak SPS/PPS w strumieniu"); return null; }
            return Base64.getEncoder().encodeToString(sps) + "," + Base64.getEncoder().encodeToString(pps);
        }
    }

    /** Dzieli bajty po startcode'ach 00 00 01 / 00 00 00 01 (bez nich – zwraca całość). */
    static List<byte[]> splitAnnexB(byte[] b) {
        List<byte[]> out = new ArrayList<>();
        int start = 0;
        for (int i = 0; i + 2 < b.length; i++) {
            if (b[i] == 0 && b[i + 1] == 0 && b[i + 2] == 1) {
                int e = i;
                while (e > start && b[e - 1] == 0) e--;
                if (e > start) out.add(java.util.Arrays.copyOfRange(b, start, e));
                start = i + 3;
                i += 2;
            }
        }
        if (start < b.length) out.add(java.util.Arrays.copyOfRange(b, start, b.length));
        return out;
    }

    static final class Resp {
        int code;
        Map<String, String> h = new HashMap<>();
        List<String> auth = new ArrayList<>();
        byte[] body = new byte[0];
        String header(String k) { return h.get(k); }
    }

    /** Minimalny klient RTSP (z logowaniem Basic i Digest). */
    static final class Rtsp {
        final InputStream in;
        final OutputStream out;
        final String user, pass;
        int cseq = 1;
        String authHdr = null;   // Basic …
        String realm, nonce, qop, opaque;
        int nc = 0;

        Rtsp(Socket s, String user, String pass) throws IOException {
            in = new java.io.BufferedInputStream(s.getInputStream());
            out = s.getOutputStream();
            this.user = user; this.pass = pass;
        }

        String authorization(String method, String uri) throws Exception {
            if (nonce != null) {
                String ha1 = md5(user + ":" + realm + ":" + pass), ha2 = md5(method + ":" + uri);
                StringBuilder a = new StringBuilder("Digest username=\"" + user + "\", realm=\"" + realm + "\", nonce=\"" + nonce + "\", uri=\"" + uri + "\"");
                if (qop != null) {
                    String ncs = String.format(Locale.ROOT, "%08x", ++nc), cn = Long.toHexString(System.nanoTime());
                    a.append(", qop=auth, nc=").append(ncs).append(", cnonce=\"").append(cn).append("\", response=\"")
                        .append(md5(ha1 + ":" + nonce + ":" + ncs + ":" + cn + ":auth:" + ha2)).append("\"");
                } else a.append(", response=\"").append(md5(ha1 + ":" + nonce + ":" + ha2)).append("\"");
                if (opaque != null) a.append(", opaque=\"").append(opaque).append("\"");
                return a.toString();
            }
            return authHdr;
        }

        void send(String method, String uri, String extra) throws Exception {
            String a = authorization(method, uri);
            String msg = method + " " + uri + " RTSP/1.0\r\nCSeq: " + (cseq++) + "\r\nUser-Agent: Kalendarz\r\n"
                + (a != null ? "Authorization: " + a + "\r\n" : "") + extra + "\r\n";
            out.write(msg.getBytes(StandardCharsets.ISO_8859_1));
            out.flush();
        }

        Resp req(String method, String uri, String extra) throws Exception {
            send(method, uri, extra);
            Resp r = read();
            if (r.code == 401 && !user.isEmpty() && nonce == null && authHdr == null) {
                String dig = null, basic = null;
                for (String w : r.auth) {
                    if (w.regionMatches(true, 0, "Digest", 0, 6)) dig = w;
                    else if (w.regionMatches(true, 0, "Basic", 0, 5)) basic = w;
                }
                if (dig != null) {
                    realm = param(dig, "realm"); nonce = param(dig, "nonce"); opaque = param(dig, "opaque");
                    String q = param(dig, "qop");
                    qop = q != null && q.toLowerCase(Locale.ROOT).contains("auth") ? "auth" : null;
                    if (realm == null) realm = "";
                } else {
                    authHdr = "Basic " + Base64.getEncoder().encodeToString((user + ":" + pass).getBytes(StandardCharsets.UTF_8));
                }
                send(method, uri, extra);
                r = read();
            }
            return r;
        }

        Resp read() throws IOException {
            while (true) {
                int b = in.read();
                if (b < 0) throw new IOException("koniec połączenia");
                if (b == '$') {  // dane przed odpowiedzią – pomiń
                    in.read();
                    int len = (in.read() << 8) | in.read();
                    readN(in, len);
                    continue;
                }
                return parse(b);
            }
        }

        void skipMessage(int first) throws IOException { parse(first); }

        Resp parse(int first) throws IOException {
            Resp r = new Resp();
            StringBuilder line = new StringBuilder();
            line.append((char) first);
            boolean firstLine = true;
            while (true) {
                int c = in.read();
                if (c < 0) throw new IOException("koniec połączenia");
                if (c == '\r') continue;
                if (c != '\n') { line.append((char) c); if (line.length() > 8192) throw new IOException("za długa linia"); continue; }
                String l = line.toString();
                line.setLength(0);
                if (firstLine) {
                    firstLine = false;
                    Matcher m = Pattern.compile("^RTSP/\\d\\.\\d\\s+(\\d+)").matcher(l);
                    if (m.find()) r.code = Integer.parseInt(m.group(1));
                    continue;
                }
                if (l.isEmpty()) break;
                int i = l.indexOf(':');
                if (i <= 0) continue;
                String k = l.substring(0, i).trim().toLowerCase(Locale.ROOT), v = l.substring(i + 1).trim();
                if (k.equals("www-authenticate")) r.auth.add(v);
                r.h.put(k, v);
            }
            String cl = r.h.get("content-length");
            if (cl != null) r.body = readN(in, Integer.parseInt(cl.trim()));
            return r;
        }
    }

    private static String param(String h, String k) {
        Matcher m = Pattern.compile("(?i)\\b" + k + "\\s*=\\s*(\"([^\"]*)\"|([^,\\s]+))").matcher(h);
        return m.find() ? (m.group(2) != null ? m.group(2) : m.group(3)) : null;
    }

    private static String md5(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.ISO_8859_1));
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format(Locale.ROOT, "%02x", x));
        return b.toString();
    }
}
