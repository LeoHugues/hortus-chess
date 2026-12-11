package app.hortuschess

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import dev.hotwire.core.turbo.visit.VisitProposal
import dev.hotwire.navigation.activities.HotwireActivity
import dev.hotwire.navigation.navigator.NavigatorConfiguration
import dev.hotwire.navigation.routing.Router

/**
 * The sign-ins that leave Hortus Chess's pages.
 *
 * - Lichess (linking an account): its authorisation page opens inside the app (AuthActivity).
 * - The server's shared account (Pocket ID) asks for a passkey, which a WebView cannot use: its page
 *   opens in the phone's browser (a Custom Tab). The browser signs in for the app's sign-in (its state)
 *   and comes back with a ticket (hortuschess://connexion?ticket=…) that only the app's session can use
 *   (see src/Sso/AppHandoff.php on the server).
 */
object SignIn {
    private const val SHARED_ACCOUNT_HOST = "id.thesweetspotgame.cloud"
    private const val RETURN_SCHEME = "hortuschess"
    private const val RETURN_HOST = "connexion"
    private val TOKEN = Regex("^[A-Za-z0-9_-]{16,64}$")

    fun isLichess(uri: Uri) = uri.host == "lichess.org" && uri.path.orEmpty().startsWith("/oauth")

    fun isSharedAccount(uri: Uri) = uri.host == SHARED_ACCOUNT_HOST

    /** The provider's page asked by the app's session: the same sign-in, done in the browser. */
    fun openInBrowser(context: Context, providerPage: Uri) {
        val state = providerPage.getQueryParameter("state")?.takeIf { TOKEN.matches(it) } ?: return
        val ground = ContextCompat.getColor(context, R.color.ground)
        CustomTabsIntent.Builder()
            .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(ground).build())
            .setShowTitle(true)
            .build()
            .launchUrl(context, Uri.parse("${BuildConfig.SERVER_URL}/connexion/sso/appli?state=${Uri.encode(state)}"))
    }

    /**
     * Back from the browser: the page that finishes the sign-in in the app's session, or null when the
     * browser came back empty-handed (cancelled) or the intent is not a return at all.
     */
    fun finishingPage(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (data.scheme != RETURN_SCHEME || data.host != RETURN_HOST) return null
        val ticket = data.getQueryParameter("ticket")?.takeIf { TOKEN.matches(it) } ?: return null
        return "${BuildConfig.SERVER_URL}/connexion/sso/appli/retour?ticket=${Uri.encode(ticket)}"
    }
}

/** Sends the sign-in pages where they can work, instead of Hotwire's browser tab. */
class SignInRouteDecisionHandler : Router.RouteDecisionHandler {
    override val name = "sign-in"

    override fun matches(proposal: VisitProposal, configuration: NavigatorConfiguration): Boolean {
        val uri = Uri.parse(proposal.location)
        return SignIn.isLichess(uri) || SignIn.isSharedAccount(uri)
    }

    override fun handle(proposal: VisitProposal, configuration: NavigatorConfiguration, activity: HotwireActivity): Router.Decision {
        val uri = Uri.parse(proposal.location)
        if (SignIn.isSharedAccount(uri)) {
            SignIn.openInBrowser(activity, uri)
        } else {
            (activity as? MainActivity)?.signInWithLichess(proposal.location)
        }
        return Router.Decision.CANCEL
    }
}
