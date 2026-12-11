package app.hortuschess

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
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
import dev.hotwire.core.turbo.visit.VisitProposal
import dev.hotwire.navigation.activities.HotwireActivity
import dev.hotwire.navigation.navigator.NavigatorConfiguration
import dev.hotwire.navigation.routing.Router

/**
 * Signing in with Lichess (linking an account) or with the server's shared account (Pocket ID) goes
 * through their own pages. Hotwire would open them in a browser tab, which has none of the app's cookies:
 * the sign-in could not come back to the session that started it. They open here instead, in a plain
 * WebView (the cookies are the app's, shared by every WebView); as soon as they send the player back to
 * Hortus Chess, the page is handed to the app, which opens it (and finishes the sign-in).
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

        /** The sign-in pages kept in the app: Lichess's authorisation, and the shared account. */
        fun isSignIn(uri: Uri): Boolean = when (uri.host) {
            "lichess.org" -> uri.path.orEmpty().startsWith("/oauth")
            "id.thesweetspotgame.cloud" -> true
            else -> false
        }

        fun isServer(uri: Uri): Boolean = uri.host == Uri.parse(BuildConfig.SERVER_URL).host
    }
}

/** Sends the sign-in pages to [AuthActivity] instead of a browser tab. */
class AuthRouteDecisionHandler : Router.RouteDecisionHandler {
    override val name = "sign-in"

    override fun matches(proposal: VisitProposal, configuration: NavigatorConfiguration): Boolean =
        AuthActivity.isSignIn(Uri.parse(proposal.location))

    override fun handle(proposal: VisitProposal, configuration: NavigatorConfiguration, activity: HotwireActivity): Router.Decision {
        (activity as? MainActivity)?.signIn(proposal.location)
        return Router.Decision.CANCEL
    }
}
