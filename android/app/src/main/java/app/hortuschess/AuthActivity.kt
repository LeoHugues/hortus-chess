package app.hortuschess

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding

/**
 * Linking a Lichess account goes through Lichess's own authorisation page. Hotwire would open it in a
 * browser tab, which has none of the app's cookies: the sign-in could not come back to the session that
 * started it. It opens here instead, in a plain WebView (the cookies are the app's, shared by every
 * WebView); as soon as Lichess sends the player back to Hortus Chess, the page is handed to the app,
 * which opens it (and finishes the sign-in). The shared account needs a passkey: see SignIn.kt.
 */
class AuthActivity : AppCompatActivity() {
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        val ground = ContextCompat.getColor(this, R.color.ground)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(ground), navigationBarStyle = SystemBarStyle.dark(ground))
        super.onCreate(savedInstanceState)

        val webView = WebView(this).apply {
            setBackgroundColor(ground)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (!request.isForMainFrame || !isServer(request.url)) return false
                    setResult(Activity.RESULT_OK, Intent().putExtra(EXTRA_RETURN, request.url.toString()))
                    finish()
                    return true
                }

                /** Closed by Android in the background: back to the app (unanswered, it would close it whole). */
                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    CrashReport.note(this@AuthActivity, "Page de connexion fermée par Android")
                    finish()
                    return true
                }
            }
        }
        setContentView(webView)
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.updatePadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val location = intent.getStringExtra(EXTRA_LOCATION)
        if (location == null) finish() else webView.loadUrl(location)
    }

    companion object {
        const val EXTRA_LOCATION = "location"
        const val EXTRA_RETURN = "return"

        fun isServer(uri: Uri): Boolean = uri.host == Uri.parse(BuildConfig.SERVER_URL).host
    }
}
