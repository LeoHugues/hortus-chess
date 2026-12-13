package app.hortuschess

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import dev.hotwire.core.turbo.visit.VisitAction
import dev.hotwire.core.turbo.visit.VisitOptions
import dev.hotwire.navigation.activities.HotwireActivity
import dev.hotwire.navigation.navigator.NavigatorConfiguration

class MainActivity : HotwireActivity() {
    /** Back from Lichess's page: the app opens the page it came back to, on its own server. */
    private val lichess = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val location = result.data?.getStringExtra(AuthActivity.EXTRA_RETURN) ?: return@registerForActivityResult
        delegate.currentNavigator?.route(location)
    }

    /** Android 13+'s question « Autoriser Hortus Chess à envoyer des notifications ? », answered. */
    private var onNotificationAnswer: ((Boolean) -> Unit)? = null
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        onNotificationAnswer?.invoke(granted)
        onNotificationAnswer = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val ground = ContextCompat.getColor(this, R.color.ground)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(ground),
            navigationBarStyle = SystemBarStyle.dark(ground),
        )
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        // Keep the pages clear of the status bar, the navigation bar and the keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(R.id.main_nav_host)) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.updatePadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        // Did the app crash or freeze last time? Noted, and offered to share (CrashReport).
        if (savedInstanceState == null) {
            CrashReport.check(this)
            // Just updated (maybe silently)? « Hortus Chess est passé en 1.0.n ».
            Updater.announce(this)
        }
    }

    override fun onStart() {
        super.onStart()
        // On screen: a notice about the page shown is not shown (Push).
        Push.onScreen(this)
    }

    override fun onResume() {
        super.onResume()
        recoverClosedPage()
        // A newer build published? It is downloaded, then installed (see Updater).
        Updater.check(this)
    }

    override fun onStop() {
        super.onStop()
        Push.offScreen(this)
        // The sign-in's cookies on disk now: the WebView writes them only from time to time, and Android
        // may close the app before it has (a fresh sign-in would then be lost).
        CookieManager.getInstance().flush()
        // Leaving the app: the right moment for a silent update.
        Updater.installIfReady(this)
    }

    /**
     * Back to the app after Android closed the page's renderer to free memory while it was in the background:
     * the page is loaded again, now that it is visible (Android's advice: recover on return, not in the
     * background). Without this, the app came back to a frozen screen and had to be restarted.
     */
    private fun recoverClosedPage() {
        val navigator = delegate.currentNavigator ?: return
        val location = navigator.location ?: return
        if (navigator.session.isRenderProcessGone) {
            CrashReport.note(this, "Page fermée par Android en arrière-plan, rechargée au retour : $location")
            navigator.route(location, VisitOptions(action = VisitAction.REPLACE))
        }
    }

    /** Back from the browser with the shared account's sign-in (hortuschess://connexion): it is finished here. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // In place of the preparing page, so that going back does not lead to it.
        SignIn.finishingPage(intent)?.let { delegate.currentNavigator?.route(it, VisitOptions(action = VisitAction.REPLACE)) }
        // A notification tapped: the page it is about (« À toi de jouer » : the game).
        Push.pageOf(intent)?.let { delegate.currentNavigator?.route(it) }
    }

    /** Asks Android 13+ for the right to notify; [answer] gets whether it was given. */
    fun askNotificationPermission(answer: (Boolean) -> Unit) {
        onNotificationAnswer = answer
        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    /** The page on screen. */
    fun currentLocation(): String? = delegate.currentNavigator?.location

    fun signInWithLichess(location: String) {
        lichess.launch(Intent(this, AuthActivity::class.java).putExtra(AuthActivity.EXTRA_LOCATION, location))
    }

    override fun navigatorConfigurations() = listOf(
        NavigatorConfiguration(
            name = "main",
            // Started by the browser's return (the app had been closed meanwhile): the sign-in is finished first.
            // Or by a tapped notification: its page.
            startLocation = SignIn.finishingPage(intent) ?: Push.pageOf(intent) ?: "${BuildConfig.SERVER_URL}/",
            navigatorHostId = R.id.main_nav_host,
        )
    )
}
