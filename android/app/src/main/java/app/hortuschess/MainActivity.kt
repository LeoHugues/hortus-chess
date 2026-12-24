package app.hortuschess

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.CookieManager
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import com.google.android.material.bottomnavigation.BottomNavigationView
import dev.hotwire.core.turbo.visit.VisitAction
import dev.hotwire.core.turbo.visit.VisitOptions
import dev.hotwire.navigation.activities.HotwireActivity
import dev.hotwire.navigation.destinations.HotwireDestination
import dev.hotwire.navigation.navigator.Navigator
import dev.hotwire.navigation.navigator.NavigatorConfiguration
import dev.hotwire.navigation.tabs.HotwireBottomNavigationController
import dev.hotwire.navigation.tabs.HotwireBottomTab
import dev.hotwire.navigation.tabs.navigatorConfigurations

/**
 * The app: a native tab bar at the foot (Accueil, Entraînement, Jouer, Apprendre, Profil) and, above it, one
 * navigator per tab. Each tab keeps its own pile of screens and its page, loaded once: going from one tab to
 * another shows it at once, as it was left. Tapping the current tab again goes back to its first screen.
 *
 * The bar steps aside where one plays (a board on the whole screen: `tab_bar: hidden` in the path configuration,
 * src/Native/NativeConfiguration.php), when the keyboard is up, in a sheet, and while no player is signed in.
 * The pages give it its badges (TabsComponent): the games where it is the player's turn on « Jouer », the unread
 * notices on « Accueil ».
 *
 * Back, in order: what is open over the page (a sheet, a celebration: the page closes it, closeOnBack.ts), the
 * screen before in this tab, « Accueil » from another tab's first screen, and from Accueil's, out of the app (with
 * Android's own animation: the app then leaves back to the system).
 */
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

    private val tabs: List<HotwireBottomTab> by lazy {
        val server = BuildConfig.SERVER_URL
        listOf(
            tab(R.string.tab_home, R.drawable.tab_home, R.id.home_nav_host, "home", "$server/"),
            tab(R.string.tab_puzzles, R.drawable.tab_puzzle, R.id.puzzles_nav_host, "puzzles", "$server/problemes"),
            tab(R.string.tab_play, R.drawable.tab_play, R.id.play_nav_host, "play", "$server/jouer"),
            tab(R.string.tab_learn, R.drawable.tab_learn, R.id.learn_nav_host, "learn", "$server/apprendre"),
            tab(R.string.tab_profile, R.drawable.tab_profile, R.id.profile_nav_host, "profile", "$server/profil"),
        )
    }

    private lateinit var bar: BottomNavigationView
    private lateinit var tabBar: HotwireBottomNavigationController
    private lateinit var hosts: View
    private var insets: WindowInsetsCompat? = null

    /** Signed in, as the last page said: null until one has. */
    private var signedIn: Boolean? = null

    /** Something open over the page, per tab (each has its own web view): back closes it first. */
    private val layersOpen = mutableMapOf<String, Boolean>()

    /** The tabs' navigators, by name, as they get ready. */
    private val navigators = mutableMapOf<String, Navigator>()

    /** Back waits for the page's answer only so long. */
    private val clock = Handler(Looper.getMainLooper())

    private val back = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() = goBack(askPage = true)
    }

    /**
     * The page the app was opened for (a notification tapped, the shared account's sign-in), until « Accueil » is on
     * screen and can lead to it. Not as soon as its navigator says it is ready: its screen is not created yet, and
     * leaving a screen that does not exist closed the app.
     */
    private var opening: Pair<String, VisitOptions>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(ContextCompat.getColor(this, R.color.ground)),
            navigationBarStyle = SystemBarStyle.dark(ContextCompat.getColor(this, R.color.nav)),
        )
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        bar = findViewById(R.id.bottom_nav)
        hosts = findViewById(R.id.tab_hosts)

        tabBar = HotwireBottomNavigationController(activity = this, view = bar)
        tabBar.load(tabs)
        // The icons keep their own colours: « Jouer » in clay, the current tab solid and cream.
        bar.itemIconTintList = null
        tabBar.setOnTabSelectedListener { _, _ ->
            showTabBar()
            updateBack()
            // Once the tab is changed for good.
            bar.post { navigators.values.forEach(::tellTab) }
        }

        // The pages keep clear of the status bar, and of the navigation bar when the tab bar is not there to; the
        // tab bar takes the navigation bar's height itself (HotwireBottomNavigationController).
        ViewCompat.setOnApplyWindowInsetsListener(hosts) { _, windowInsets ->
            insets = windowInsets
            padPages()
            WindowInsetsCompat.CONSUMED
        }
        bar.viewTreeObserver.addOnGlobalLayoutListener { padPages() }

        // After Hotwire's own (registered in super.onCreate), so asked first.
        onBackPressedDispatcher.addCallback(this, back)

        if (savedInstanceState == null) {
            // Started by the browser's return (the app had been closed meanwhile): the sign-in is finished first.
            // Or by a tapped notification: its page, over Accueil.
            opening = SignIn.finishingPage(intent)?.let { it to VisitOptions(action = VisitAction.REPLACE) }
                ?: Push.pageOf(intent)?.let { it to VisitOptions() }
            // Did the app crash or freeze last time? Noted, and offered to share (CrashReport).
            CrashReport.check(this)
            // Just updated (maybe silently)? « Hortus Chess est passé en 1.0.n ».
            Updater.announce(this)
        }
    }

    override fun onNavigatorReady(navigator: Navigator) {
        super.onNavigatorReady(navigator)
        navigators[navigator.configuration.name] = navigator
    }

    override fun onStart() {
        super.onStart()
        // On screen: a notice about the page shown is not shown (Push).
        Push.onScreen(this)
    }

    override fun onResume() {
        super.onResume()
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

    /** Back from the browser with the shared account's sign-in (hortuschess://connexion): it is finished here. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // In place of the preparing page, so that going back does not lead to it.
        SignIn.finishingPage(intent)?.let { delegate.currentNavigator?.route(it, VisitOptions(action = VisitAction.REPLACE)) }
        // A notification tapped: the page it is about (« À toi de jouer » : the game), in the tab shown.
        Push.pageOf(intent)?.let { delegate.currentNavigator?.route(it) }
    }

    /** A screen came on top of its tab's pile (WebFragment): in the tab shown, the bar follows it. */
    fun onScreenShown(destination: HotwireDestination) {
        if (destination.navigator !== delegate.currentNavigator) return
        showTabBar(destination)
        updateBack()
        val (location, options) = opening ?: return
        opening = null
        destination.navigator.route(location, options)
    }

    /** The page says whether something is open over it (NavigationComponent). */
    fun onLayers(navigator: Navigator, open: Boolean) {
        layersOpen[navigator.configuration.name] = open
        updateBack()
    }

    /**
     * Tells a tab's page whether it is the one on screen: Android holds them all for visible, and each went on asking
     * the server behind the others (assets/chess/ui/freshness.ts). Told again to every page that has just loaded.
     */
    fun tellTab(navigator: Navigator) {
        val aside = navigator !== delegate.currentNavigator
        navigator.session.webView.evaluateJavascript("window.hortusAside=$aside;document.dispatchEvent(new Event('hortus:tab'))", null)
    }

    /**
     * Back. [askPage]: first, the page closes what is open over it, if it said there was something; it answers
     * `pass` when there was nothing after all, and back goes on without it. So it does when the page says nothing
     * (Android closed it, it is frozen): back always leads somewhere.
     */
    fun goBack(askPage: Boolean) {
        val navigator = delegate.currentNavigator
        when {
            askPage && navigator != null && layersOpen[navigator.configuration.name] == true -> {
                val silent = Runnable {
                    layersOpen[navigator.configuration.name] = false
                    if (navigator === delegate.currentNavigator) goBack(askPage = false)
                }
                clock.postDelayed(silent, ANSWER)
                // The answer: the page has heard, whatever it does of it.
                navigator.session.webView.evaluateJavascript("window.hortusReady===true&&(document.dispatchEvent(new Event('hortus:back')),true)") { heard ->
                    if (heard == "true") clock.removeCallbacks(silent)
                }
            }
            navigator != null && !navigator.isAtStartDestination() -> navigator.pop()
            tabBar.currentTab != tabs.first() && signedIn != false -> tabBar.selectTab(0)
            else -> {
                // Out of the app, as Android does it.
                back.isEnabled = false
                onBackPressedDispatcher.onBackPressed()
            }
        }
        updateBack()
    }

    /**
     * What a page says (TabsComponent): the badges, and whether a player is signed in. A change of player (signed
     * out, signed in) starts every tab afresh on its first page, Accueil shown: none keeps the other one's pages.
     */
    fun onPageState(destination: HotwireDestination, signedIn: Boolean, turns: Int, unread: Int) {
        showBadges(turns = if (signedIn) turns else 0, unread = if (signedIn) unread else 0)
        val before = this.signedIn
        this.signedIn = signedIn
        if (before != null && before != signedIn) {
            tabBar.selectTab(0)
            layersOpen.clear()
            delegate.resetNavigators()
        }
        if (destination.navigator === delegate.currentNavigator) showTabBar(destination)
        updateBack()
    }

    /** Asks Android 13+ for the right to notify; [answer] gets whether it was given. */
    fun askNotificationPermission(answer: (Boolean) -> Unit) {
        onNotificationAnswer = answer
        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    /** The page on screen. */
    fun currentLocation(): String? = delegate.currentNavigator?.location

    /** Something new came for the player: the page on screen asks the server again (assets/chess/ui/freshness.ts). */
    fun tellNews() {
        delegate.currentNavigator?.session?.webView
            ?.evaluateJavascript("document.dispatchEvent(new Event('hortus:news'))", null)
    }

    fun signInWithLichess(location: String) {
        lichess.launch(Intent(this, AuthActivity::class.java).putExtra(AuthActivity.EXTRA_LOCATION, location))
    }

    override fun navigatorConfigurations(): List<NavigatorConfiguration> = tabs.navigatorConfigurations

    /**
     * The app takes back only when it has something to do with it: on Accueil's first screen, with nothing open,
     * Android has it, and shows its own animation (the app leaving) as the finger draws it.
     */
    private fun updateBack() {
        val navigator = delegate.currentNavigator
        back.isEnabled = navigator == null ||
            layersOpen[navigator.configuration.name] == true ||
            !navigator.isAtStartDestination() ||
            (tabBar.currentTab != tabs.first() && signedIn != false)
    }

    /** The bar, or no bar: a screen where one plays, or nobody signed in. */
    private fun showTabBar(destination: HotwireDestination? = delegate.currentNavigator?.currentDestination) {
        val aside = signedIn == false || destination?.pathProperties?.get("tab_bar") == "hidden"
        val wanted = if (aside) HotwireBottomNavigationController.Visibility.HIDDEN else HotwireBottomNavigationController.Visibility.DEFAULT
        if (tabBar.visibility != wanted) tabBar.visibility = wanted
    }

    /** « Jouer »: how many games wait for the player; « Accueil »: a dot when something is unread. */
    private fun showBadges(turns: Int, unread: Int) {
        val play = tabs.indexOfFirst { it.configuration.name == "play" }
        if (turns > 0) {
            bar.getOrCreateBadge(play).apply {
                number = turns
                backgroundColor = ContextCompat.getColor(this@MainActivity, R.color.sun)
                badgeTextColor = ContextCompat.getColor(this@MainActivity, R.color.ink)
            }
        } else {
            bar.removeBadge(play)
        }
        val home = tabs.indexOfFirst { it.configuration.name == "home" }
        if (unread > 0) {
            bar.getOrCreateBadge(home).apply {
                clearNumber()
                backgroundColor = ContextCompat.getColor(this@MainActivity, R.color.clay)
            }
        } else {
            bar.removeBadge(home)
        }
    }

    private fun padPages() {
        val all = insets ?: return
        val bars = all.getInsets(WindowInsetsCompat.Type.systemBars())
        val keyboard = all.getInsets(WindowInsetsCompat.Type.ime())
        val below = if (bar.visibility == View.VISIBLE) 0 else bars.bottom
        hosts.updatePadding(bars.left, bars.top, bars.right, maxOf(keyboard.bottom, below))

        // With gesture navigation (nothing to tap below the bar), Android draws its handle, 4 dp high, in the middle
        // of the space it keeps below: the row of icons comes down by a quarter of what is left of it, so as to sit
        // halfway between the bar's top line and the handle (Material keeps an icon without its name in the middle
        // of its item, whatever its padding). With buttons, the icons stay in the middle of the bar.
        val gestures = all.getInsets(WindowInsetsCompat.Type.tappableElement()).bottom == 0
        val handle = 4 * resources.displayMetrics.density
        val down = if (gestures) maxOf(0f, (bars.bottom - handle) / 4) else 0f
        val row = bar.getChildAt(0) ?: return
        if (row.translationY != down) row.translationY = down
    }

    private fun tab(title: Int, icon: Int, host: Int, name: String, start: String) = HotwireBottomTab(
        title = getString(title),
        iconResId = icon,
        configuration = NavigatorConfiguration(name = name, startLocation = start, navigatorHostId = host),
    )

    private companion object {
        const val ANSWER = 600L // for a page to say it has heard « back »
    }
}
