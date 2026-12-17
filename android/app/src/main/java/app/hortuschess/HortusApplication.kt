package app.hortuschess

import android.app.Application
import dev.hotwire.core.bridge.BridgeComponentFactory
import dev.hotwire.core.config.Hotwire
import dev.hotwire.core.logging.HotwireLogLevel
import dev.hotwire.core.turbo.config.PathConfiguration
import dev.hotwire.navigation.config.defaultFragmentDestination
import dev.hotwire.navigation.config.registerBridgeComponents
import dev.hotwire.navigation.config.registerFragmentDestinations
import dev.hotwire.navigation.config.registerRouteDecisionHandlers
import dev.hotwire.navigation.routing.AppNavigationRouteDecisionHandler
import dev.hotwire.navigation.routing.BrowserTabRouteDecisionHandler
import dev.hotwire.navigation.routing.SystemNavigationRouteDecisionHandler

class HortusApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        // A crash's stack, kept for the report offered at the next start (CrashReport).
        CrashReport.install(this)

        // "Hotwire Native" in the user agent is how Symfony UX Native recognises the app (ux_is_native()).
        // "HortusChess/1.0.n" tells the server the app's version (src/Native/AppVersion.php: the profile shows it).
        Hotwire.config.applicationUserAgentPrefix = "HortusChess/${BuildConfig.VERSION_NAME};"
        Hotwire.config.webViewDebuggingEnabled = BuildConfig.DEBUG
        Hotwire.config.logger.logLevel = if (BuildConfig.DEBUG) HotwireLogLevel.DEBUG else HotwireLogLevel.NONE

        Hotwire.defaultFragmentDestination = WebFragment::class
        Hotwire.registerFragmentDestinations(WebFragment::class)
        // The phone's vibrations for the boards' feedback (assets/controllers/haptics_controller.ts).
        Hotwire.registerBridgeComponents(
            BridgeComponentFactory("haptics", ::HapticsComponent),
            // « Rapport de diagnostic » in the profile: shares what CrashReport noted.
            BridgeComponentFactory("diagnostic", ::DiagnosticComponent),
            // « Appli Android » in the profile: the version, and « Rechercher une mise à jour ».
            BridgeComponentFactory("update", ::UpdateComponent),
            // The notifications: asked for once, the phone's token for the server, « Notifications » in the profile.
            BridgeComponentFactory("notifications", ::NotificationsComponent),
            BridgeComponentFactory("share", ::ShareComponent),
            // The screen kept on while a board is shown (assets/controllers/keep_awake_controller.ts).
            BridgeComponentFactory("screen", ::ScreenComponent),
            // The pages' « Retour » buttons: the screen before (assets/controllers/navigation_controller.ts).
            BridgeComponentFactory("navigation", ::NavigationComponent),
            // The tab bar's badges and whether a player is signed in (assets/controllers/native_tabs_controller.ts).
            // Its name in the user agent tells the server that the app draws the bar (src/Native/NativeTabs.php).
            BridgeComponentFactory("tabs", ::TabsComponent),
        )
        // « À toi de jouer », pushed by the server (Push).
        Push.setUp(this)
        // Sign-in pages first (Lichess in the app, the shared account in the browser), then Hotwire’s own routes.
        Hotwire.registerRouteDecisionHandlers(
            SignInRouteDecisionHandler(),
            AppNavigationRouteDecisionHandler(),
            BrowserTabRouteDecisionHandler(),
            SystemNavigationRouteDecisionHandler(),
        )

        // Served by Symfony UX Native, see src/Native/NativeConfiguration.php: v2 says where the tab bar steps aside.
        Hotwire.loadPathConfiguration(
            context = this,
            location = PathConfiguration.Location(remoteFileUrl = "${BuildConfig.SERVER_URL}/native/android_v2.json"),
        )
    }
}
