package com.tomsstuff.loopfold;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Shows the Loopfold site, and Newgrounds next to it. When the player taps Download on Newgrounds, the song comes here,
 * in the background, and the game opens it. The page's side is "fromPhone" in src/songs.js and src/main.js.
 */
public class MainActivity extends Activity {
    private static final String SITE = "https://tomvinograd.github.io/loopfold/", SONG = "from-phone";
    private static final long MOST = 80L << 20;
    private String site = SITE;
    private WebView game, shop;
    private View shopBox;
    private ProgressBar shopBar;
    private ValueCallback<Uri[]> chooser;
    private boolean ready, test;
    private final List<String> waiting = new ArrayList<>();   // for a page that is still opening
    private final ExecutorService work = Executors.newFixedThreadPool(2);

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        test = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (test && getIntent().getStringExtra("site") != null) site = getIntent().getStringExtra("site");
        WebView.setWebContentsDebuggingEnabled(test);
        File[] old = songs().listFiles();
        if (old != null) for (File f : old) f.delete();
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return song(r.getUrl()); }
        });
        FrameLayout all = new FrameLayout(this);
        game = view();
        game.getSettings().setMediaPlaybackRequiresUserGesture(false);
        game.addJavascriptInterface(new Phone(), "LoopfoldApp");
        game.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return song(r.getUrl()); }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {   // only the game lives in this view
                if (r.getUrl().toString().startsWith(site) && !ours(r.getUrl())) return false;
                if (ours(r.getUrl())) openShop(r.getUrl().toString()); else outside(r.getUrl());
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='background:#15130f;color:#fff3de;font:18px sans-serif;padding:80px 24px;text-align:center'><h2>Loopfold</h2><p>The first time, Loopfold needs the internet.</p><p><a style='color:#e3a52f;font-weight:bold' href='" + site + "'>Try again</a>", "text/html", "utf-8", null);
            }
        });
        game.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = done;
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*"), 1); }
                catch (ActivityNotFoundException e) { chooser = null; return false; }
                return true;
            }
        });
        all.addView(game);
        all.addView(shopBox = shopBox());
        setContentView(all);
        game.loadUrl(site);
        shared(getIntent());
    }

    private WebView view() {
        WebView v = new WebView(this);
        v.setBackgroundColor(0xff15130f);
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        return v;
    }

    /** Newgrounds, with a bar that leads back to the game. */
    private View shopBox() {
        float d = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this), bar = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(0xff15130f);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        Button back = new Button(this);
        back.setText("Back to game");
        back.setAllCaps(false);
        back.setTextSize(15);
        back.setOnClickListener((v) -> closeShop());
        TextView tip = new TextView(this);
        tip.setText("Open a song and tap its Download button");
        tip.setTextColor(0xfffff3de);
        tip.setTextSize(14);
        tip.setPadding((int) (10 * d), 0, (int) (12 * d), 0);
        bar.addView(back, new LinearLayout.LayoutParams(-2, (int) (52 * d)));
        bar.addView(tip, new LinearLayout.LayoutParams(0, -2, 1));
        shopBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        shop = view();
        shop.getSettings().setLoadWithOverviewMode(true);
        shop.getSettings().setUseWideViewPort(true);
        shop.getSettings().setBuiltInZoomControls(true);
        shop.getSettings().setDisplayZoomControls(false);
        shop.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (r.isForMainFrame() && String.valueOf(u.getHost()).endsWith(".ngfiles.com") && String.valueOf(u.getPath()).endsWith(".mp3")) { download(u.toString(), null, "audio/mpeg"); return true; }
                return !"https".equals(u.getScheme()) && !"http".equals(u.getScheme());   // no jumps to other apps
            }
        });
        shop.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView v, int p) { shopBar.setProgress(p); shopBar.setVisibility(p < 100 ? View.VISIBLE : View.INVISIBLE); }
        });
        shop.setDownloadListener((url, agent, disposition, type, length) -> download(url, disposition, type));
        box.addView(bar);
        box.addView(shopBar, new LinearLayout.LayoutParams(-1, (int) (4 * d)));
        box.addView(shop, new LinearLayout.LayoutParams(-1, 0, 1));
        box.setVisibility(View.GONE);
        return box;
    }

    private static boolean in(String host, String name) { return host != null && (host.equals(name) || host.endsWith("." + name)); }
    private boolean ours(Uri u) { return (test && u.toString().startsWith("http://localhost:8124/")) || "https".equals(u.getScheme()) && (in(u.getHost(), "newgrounds.com") || in(u.getHost(), "ngfiles.com")); }

    private void openShop(String url) { shopBox.setVisibility(View.VISIBLE); shop.onResume(); shop.loadUrl(url); }
    private void closeShop() { shopBox.setVisibility(View.GONE); shop.loadUrl("about:blank"); shop.clearHistory(); }   // blank: its music stops

    private void outside(Uri u) {
        if (!"https".equals(u.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException ignored) { }
    }

    // ---- songs that come in: from Newgrounds, or from the Share menu
    private File songs() { File d = new File(getCacheDir(), "songs"); d.mkdirs(); return d; }

    private void download(String url, String disposition, String type) {
        String name = URLUtil.guessFileName(url, disposition, type), agent = shop.getSettings().getUserAgentString(), from = shop.getUrl();
        boolean audio = (type != null && type.startsWith("audio/")) || name.matches("(?i).*\\.(mp3|m4a|wav|ogg|flac)");
        closeShop();
        if (!ours(Uri.parse(url)) || !audio) { tell("failed", name, "This is not a song file from Newgrounds."); return; }
        tell("loading", name, 0);
        work.execute(() -> {
            HttpURLConnection c = null;
            try {
                String at = url;
                for (int hop = 0; ; hop++) {   // step by step, so that cookies go only to the site they belong to
                    if (hop > 5 || !ours(Uri.parse(at))) throw new IOException("address");
                    c = (HttpURLConnection) new URL(at).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("User-Agent", agent);
                    if (from != null && ours(Uri.parse(from))) c.setRequestProperty("Referer", from);
                    String cookies = CookieManager.getInstance().getCookie(at);
                    if (cookies != null) c.setRequestProperty("Cookie", cookies);
                    int code = c.getResponseCode();
                    if (code < 300 || code > 399) { if (code != 200) throw new IOException("answer " + code); if (String.valueOf(c.getContentType()).startsWith("text/")) throw new IOException("a page, not a song"); break; }
                    at = new URL(new URL(at), c.getHeaderField("Location")).toString();
                    c.disconnect();
                }
                take(c.getInputStream(), name, c.getContentLengthLong());
            } catch (Exception e) { android.util.Log.w("Loopfold", e); tell("failed", name, "Check the connection and try again."); }
            finally { if (c != null) c.disconnect(); }
        });
    }

    private void take(InputStream from, String name, long size) throws IOException {
        File f = File.createTempFile("song", ".song", songs());
        try (InputStream i = from; OutputStream o = new FileOutputStream(f)) {
            byte[] b = new byte[65536];
            long n = 0;
            int last = 0;
            for (int k; (k = i.read(b)) > 0; ) {
                o.write(b, 0, k);
                n += k;
                if (n > MOST) throw new IOException("too big");
                int p = size > 0 ? (int) (n * 100 / size) : 0;
                if (p != last) tell("loading", name, last = p);
            }
            if (n == 0 || (size > 0 && n < size)) throw new IOException("cut off");
        } catch (IOException e) { f.delete(); throw e; }
        tell("song", name, f.getName());
    }

    /** The page reads the song from an address of its own, answered here. */
    private WebResourceResponse song(Uri u) {
        if (!u.toString().startsWith(site + SONG + "/")) return null;
        try { return new WebResourceResponse("audio/mpeg", null, new FileInputStream(new File(songs(), new File(u.getLastPathSegment()).getName()))); }
        catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0])); }
    }

    private void tell(String what, String name, Object x) {
        String js = "fromPhone." + what + "(" + JSONObject.quote(name) + "," + (x instanceof String ? JSONObject.quote((String) x) : x) + ")";
        runOnUiThread(() -> { if (ready) game.evaluateJavascript(js, null); else waiting.add(js); });
    }

    private void shared(Intent n) {
        if (n == null || !Intent.ACTION_SEND.equals(n.getAction())) return;
        Uri u = n.getParcelableExtra(Intent.EXTRA_STREAM);
        if (u == null) { String t = n.getStringExtra(Intent.EXTRA_TEXT); if (t != null) tell("text", t, 0); return; }
        if (!"content".equals(u.getScheme())) return;
        work.execute(() -> {
            String name = "Song.mp3";
            try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0); } catch (Exception ignored) { }
            try { take(getContentResolver().openInputStream(u), name, 0); } catch (Exception e) { tell("failed", name, "The file could not be read."); }
        });
    }

    @Override protected void onNewIntent(Intent n) { super.onNewIntent(n); if (Intent.ACTION_SEND.equals(n.getAction())) closeShop(); shared(n); }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (chooser != null) chooser.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
        chooser = null;
    }

    @Override
    public void onBackPressed() {
        if (shopBox.getVisibility() == View.VISIBLE) { if (shop.canGoBack()) shop.goBack(); else closeShop(); }
        else if (game.canGoBack()) game.goBack();
        else moveTaskToBack(true);
    }

    @Override protected void onPause() { super.onPause(); game.onPause(); shop.onPause(); }
    @Override protected void onResume() { super.onResume(); game.onResume(); shop.onResume(); }
    @Override protected void onDestroy() { game.destroy(); shop.destroy(); work.shutdownNow(); super.onDestroy(); }

    /** What the game's page may ask. Only the game is ever shown in that view. */
    private class Phone {
        @JavascriptInterface public int version() { return 1; }
        @JavascriptInterface public void newgrounds(String url) { if (ours(Uri.parse(url))) runOnUiThread(() -> openShop(url)); }
        @JavascriptInterface public void ready() { runOnUiThread(() -> { ready = true; for (String js : waiting) game.evaluateJavascript(js, null); waiting.clear(); }); }
        /** The game has its copy. */
        @JavascriptInterface public void done(String file) { new File(songs(), new File(file).getName()).delete(); }
    }
}
