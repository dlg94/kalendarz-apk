package pl.d4g.kalendarz;

import android.graphics.Color;
import android.graphics.Matrix;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.rtsp.RtspMediaSource;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashMap;
import java.util.Map;

/**
 * Podgląd kamer RTSP (rtsp://user:hasło@192.168…:554/…) – WebView nie umie RTSP, więc obraz rysuje
 * ExoPlayer (Media3) w widoku położonym nad WebView dokładnie w miejscu kafelka.
 * Położenie i widoczność ustawia apk/rtsp.js (show/hide z prostokątem w px CSS).
 */
@OptIn(markerClass = UnstableApi.class)
@CapacitorPlugin(name = "KalRtsp")
public class KalRtspPlugin extends Plugin {

    private static final String TAG = "KalRtsp";
    private static final long RETRY_MS = 5000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Cam> cams = new HashMap<>();
    private FrameLayout overlay;
    private boolean paused = false;

    private class Cam {
        final String id;
        String url = "";
        FrameLayout box;
        TextureView tv;
        ExoPlayer player;
        int vw, vh;              // rozmiar obrazu z kamery
        float ratio = 1f;        // proporcje pikseli
        Runnable retry;

        Cam(String id) { this.id = id; }
    }

    // ───────────────────────── metody dla JS ─────────────────────────

    @PluginMethod
    public void show(PluginCall call) {
        String id = call.getString("id", "");
        String url = call.getString("url", "");
        float d = getContext().getResources().getDisplayMetrics().density;
        int x = Math.round(call.getFloat("x", 0f) * d), y = Math.round(call.getFloat("y", 0f) * d);
        int w = Math.max(1, Math.round(call.getFloat("w", 1f) * d)), h = Math.max(1, Math.round(call.getFloat("h", 1f) * d));
        if (id.isEmpty() || !url.matches("(?i)^rtsps?://.+")) { call.reject("Adres musi zaczynać się od rtsp://"); return; }
        main.post(() -> {
            Cam c = cams.get(id);
            if (c == null) { c = create(id); cams.put(id, c); }
            place(c, x, y, w, h);
            if (!url.equals(c.url)) { c.url = url; start(c); }
        });
        call.resolve();
    }

    @PluginMethod
    public void hide(PluginCall call) {
        String id = call.getString("id", "");
        main.post(() -> release(cams.remove(id)));
        call.resolve();
    }

    @PluginMethod
    public void hideAll(PluginCall call) {
        main.post(this::releaseAll);
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        paused = true;
        main.post(() -> { for (Cam c : cams.values()) stopPlayer(c); });
    }

    @Override
    protected void handleOnResume() {
        paused = false;
        main.post(() -> { for (Cam c : cams.values()) start(c); });
    }

    @Override
    protected void handleOnDestroy() {
        main.post(this::releaseAll);
    }

    // ───────────────────────── widoki ─────────────────────────

    private FrameLayout overlay() {
        if (overlay != null) return overlay;
        WebView wv = getBridge().getWebView();
        ViewGroup root = (ViewGroup) wv.getParent();
        overlay = new FrameLayout(getContext());
        overlay.setClickable(false);
        overlay.setFocusable(false);
        root.addView(overlay, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return overlay;
    }

    private Cam create(String id) {
        Cam c = new Cam(id);
        c.box = new FrameLayout(getContext());
        c.box.setClickable(false);
        c.box.setFocusable(false);
        c.tv = new TextureView(getContext());
        c.tv.setAlpha(0f);  // pokaż dopiero pierwszą klatkę – wcześniej widać napis „Łączenie…” ze strony
        c.tv.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> fit(c));
        c.box.addView(c.tv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        overlay().addView(c.box);
        return c;
    }

    private void place(Cam c, int x, int y, int w, int h) {
        WebView wv = getBridge().getWebView();
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h);
        lp.leftMargin = Math.round(wv.getX()) + x;
        lp.topMargin = Math.round(wv.getY()) + y;
        c.box.setLayoutParams(lp);
        c.box.setVisibility(View.VISIBLE);
    }

    /** Cały obraz w ramce (bez rozciągania), czarne pasy po bokach. */
    private void fit(Cam c) {
        int w = c.tv.getWidth(), h = c.tv.getHeight();
        if (w == 0 || h == 0 || c.vw == 0 || c.vh == 0) return;
        float vw = c.vw * c.ratio, vh = c.vh;
        float s = Math.min(w / vw, h / vh);
        Matrix m = new Matrix();
        m.setScale(vw * s / w, vh * s / h, w / 2f, h / 2f);
        c.tv.setTransform(m);
    }

    // ───────────────────────── odtwarzacz ─────────────────────────

    private void start(Cam c) {
        if (paused || c.url.isEmpty()) return;
        stopPlayer(c);
        ExoPlayer p = new ExoPlayer.Builder(getContext()).build();
        c.player = p;
        p.setVolume(0f);
        p.setVideoTextureView(c.tv);
        p.addListener(new Player.Listener() {
            @Override
            public void onRenderedFirstFrame() {
                c.tv.setAlpha(1f);
                c.box.setBackgroundColor(Color.BLACK);
            }

            @Override
            public void onVideoSizeChanged(@NonNull VideoSize vs) {
                c.vw = vs.width;
                c.vh = vs.height;
                c.ratio = vs.pixelWidthHeightRatio > 0 ? vs.pixelWidthHeightRatio : 1f;
                fit(c);
            }

            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) retry(c);  // strumień się urwał – połącz ponownie
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException e) {
                Log.w(TAG, "Kamera " + c.id + ": " + e.getErrorCodeName());
                retry(c);
            }
        });
        RtspMediaSource src = new RtspMediaSource.Factory()
            .setForceUseRtpTcp(true)   // przez TCP – pewniejsze w Wi-Fi niż UDP
            .setSocketFactory(RtspSdpFix.factory(c.url))  // poprawki dla tanich kamer (SDP bez SPS/PPS itp.)
            .setTimeoutMs(15000)
            .createMediaSource(MediaItem.fromUri(Uri.parse(c.url)));
        p.setMediaSource(src);
        p.setPlayWhenReady(true);
        p.prepare();
    }

    private void retry(Cam c) {
        if (c.retry != null) main.removeCallbacks(c.retry);
        c.retry = () -> { if (cams.get(c.id) == c) start(c); };
        main.postDelayed(c.retry, RETRY_MS);
    }

    private void stopPlayer(Cam c) {
        if (c == null) return;
        if (c.retry != null) { main.removeCallbacks(c.retry); c.retry = null; }
        if (c.player != null) {
            c.player.release();
            c.player = null;
        }
        c.tv.setAlpha(0f);
        c.box.setBackgroundColor(Color.TRANSPARENT);
    }

    private void release(Cam c) {
        if (c == null) return;
        stopPlayer(c);
        if (overlay != null) overlay.removeView(c.box);
    }

    private void releaseAll() {
        for (Cam c : cams.values()) release(c);
        cams.clear();
    }
}
