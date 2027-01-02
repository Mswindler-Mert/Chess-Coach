package app.chesscoach.android;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int MAX_SHARED_LENGTH = 2000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // A restored activity, or one reopened from Recents, still carries the share it was
        // started with. That one was handled already.
        Intent intent = getIntent();
        boolean old = savedInstanceState != null
            || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        boolean stale = old && Intent.ACTION_SEND.equals(intent.getAction());
        setIntent(stale ? new Intent(Intent.ACTION_MAIN) : shareAsLink(intent));
        super.onCreate(savedInstanceState);
        // Every theme of the app is dark. Without a style the bars follow the phone, and a light
        // phone puts dark icons on them.
        SystemBarStyle bars = SystemBarStyle.dark(Color.TRANSPARENT);
        EdgeToEdge.enable(this, bars, bars);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(shareAsLink(intent));
    }

    /**
     * YouTube → Share sends plain text. Capacitor only tells the web app about links, so the text
     * travels on as one: {@code chesscoach://share?text=…}, read by {@code ui/sharedVideo.ts}.
     */
    private static Intent shareAsLink(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return intent;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null) return new Intent(Intent.ACTION_MAIN);
        int length = Math.min(text.length(), MAX_SHARED_LENGTH);
        Uri link = new Uri.Builder()
            .scheme("chesscoach")
            .authority("share")
            .appendQueryParameter("text", text.subSequence(0, length).toString())
            .build();
        return new Intent(Intent.ACTION_VIEW, link);
    }
}
