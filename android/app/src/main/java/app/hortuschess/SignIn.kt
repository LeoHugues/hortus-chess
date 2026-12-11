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
 * - The server's shared account (Pocket ID) asks for a passkey, which a WebView cannot use. In the app,
 *   its button opens /connexion/sso/appli/preparer, which starts the sign-in in the app's session and
 *   links to /connexion/sso/appli?state=…: that address is opened in the phone's browser (a Custom Tab),
 *   which signs in for the app's sign-in and comes back with a ticket (hortuschess://connexion?ticket=…)
 *   that only the app's session can use (see src/Sso/AppHandoff.php on the server).
 *   The provider's own addresses are no use here: they do not carry the state (Pocket ID sends
 *   /authorize on to /interaction), so one reaching the app sends it back to the preparing page.
 */
object SignIn {
    private const val SHARED_ACCOUNT_HOST = "id.thesweetspotgame.cloud"
    private const val RETURN_SCHEME = "hortuschess"
    private const val RETURN_HOST = "connexion"
    private val TOKEN = Regex("^[A-Za-z0-9_-]{16,64}$")

    fun isLichess(uri: Uri) = uri.host == "lichess.org" && uri.path.orEmpty().startsWith("/oauth")

    fun isSharedAccount(uri: Uri) = uri.host == SHARED_ACCOUNT_HOST

    /** The address that hands the app's sign-in (its state) to the browser. */
    fun isBrowserStart(uri: Uri) =
        AuthActivity.isServer(uri) && uri.path == BROWSER_START && uri.getQueryParameter("state")?.let { TOKEN.matches(it) } == true

    const val PREPARE = "/connexion/sso/appli/preparer"
    private const val BROWSER_START = "/connexion/sso/appli"

    /** The app's sign-in, done in the phone's browser. */
    fun openInBrowser(context: Context, start: Uri) {
        val state = start.getQueryParameter("state")?.takeIf { TOKEN.matches(it) } ?: return
        val ground = ContextCompat.getColor(context, R.color.ground)
        CustomTabsIntent.Builder()
            .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(ground).build())
            .setShowTitle(true)
            .build()
            .launchUrl(context, Uri.parse("${BuildConfig.SERVER_URL}$BROWSER_START?state=${Uri.encode(state)}"))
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
        return SignIn.isLichess(uri) || SignIn.isBrowserStart(uri) || SignIn.isSharedAccount(uri)
    }

    override fun handle(proposal: VisitProposal, configuration: NavigatorConfiguration, activity: HotwireActivity): Router.Decision {
        val uri = Uri.parse(proposal.location)
        when {
            SignIn.isBrowserStart(uri) -> SignIn.openInBrowser(activity, uri)
            SignIn.isLichess(uri) -> (activity as? MainActivity)?.signInWithLichess(proposal.location)
            // A page of the provider reached otherwise (an older page's button): start over the app's way.
            else -> activity.delegate.currentNavigator?.route("${BuildConfig.SERVER_URL}${SignIn.PREPARE}")
        }
        return Router.Decision.CANCEL
    }
}
