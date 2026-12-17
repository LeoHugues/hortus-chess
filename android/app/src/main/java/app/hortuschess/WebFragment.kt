package app.hortuschess

import android.annotation.SuppressLint
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import dev.hotwire.core.turbo.errors.VisitError
import dev.hotwire.core.turbo.errors.WebError
import dev.hotwire.core.turbo.visit.VisitAction
import dev.hotwire.core.turbo.visit.VisitOptions
import dev.hotwire.core.turbo.webview.HotwireWebView
import dev.hotwire.navigation.destinations.HotwireDestinationDeepLink
import dev.hotwire.navigation.fragments.HotwireWebFragment

/**
 * Every page of the app. Hortus Chess draws its own headers, so there is no native toolbar.
 *
 * A page never loads forever: while the app is in the background, Android may close the page's process, put it
 * to sleep or cut its connections. A closed one is replaced by Hotwire (since 1.4); one that no longer answers
 * is closed here, to be replaced the same way; and a page that still does not come says so, with « Réessayer ».
 */
@HotwireDestinationDeepLink(uri = "hotwire://fragment/web")
class WebFragment : HotwireWebFragment() {
    private val clock = Handler(Looper.getMainLooper())
    private var loading = false
    private val giveUp = Runnable { onEndlessLoading() }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View =
        inflater.inflate(R.layout.fragment_web, container, false)

    /**
     * No zoom, by pinch or double tap: the pages are laid out for the phone (their viewport forbids it too).
     * No scroll bar either, which Android draws over the page whatever its styles say.
     */
    override fun onWebViewAttached(webView: HotwireWebView) {
        super.onWebViewAttached(webView)
        webView.settings.setSupportZoom(false)
        webView.settings.builtInZoomControls = false
        webView.settings.displayZoomControls = false
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false
    }

    override fun onWebViewDetached(webView: HotwireWebView) {
        if (navigator.session.isRenderProcessGone) note("Page fermée par Android, remplacée")
        super.onWebViewDetached(webView)
    }

    override fun onStart() {
        super.onStart()
        if (loading) watch()
        checkPulse()
    }

    /** On top of its tab's pile: the tab bar shows, or steps aside on a screen where one plays (MainActivity). */
    override fun onResume() {
        super.onResume()
        (activity as? MainActivity)?.onScreenShown(this)
    }

    override fun onStop() {
        super.onStop()
        // Nothing is awaited in the background: the count starts again on return.
        clock.removeCallbacksAndMessages(null)
    }

    override fun onVisitStarted(location: String) {
        super.onVisitStarted(location)
        loading = true
        watch()
    }

    override fun onVisitRendered(location: String) {
        super.onVisitRendered(location)
        loaded()
    }

    override fun onVisitCompleted(location: String, completedOffline: Boolean) {
        super.onVisitCompleted(location, completedOffline)
        loaded()
    }

    override fun onVisitErrorReceived(location: String, error: VisitError) {
        loaded()
        super.onVisitErrorReceived(location, error)
    }

    override fun onVisitErrorReceivedWithCachedSnapshotAvailable(location: String, error: VisitError) {
        super.onVisitErrorReceivedWithCachedSnapshotAvailable(location, error)
        loaded()
    }

    private fun watch() {
        clock.removeCallbacks(giveUp)
        clock.postDelayed(giveUp, PATIENCE)
    }

    private fun loaded() {
        loading = false
        clock.removeCallbacks(giveUp)
    }

    /** Still loading after a long while on screen: said, with « Réessayer », rather than a wheel turning forever. */
    private fun onEndlessLoading() {
        if (!loading || view == null) return
        note("Page qui ne vient pas, chargement abandonné")
        onVisitErrorReceived(location, WebError.Timeout)
        checkPulse()
    }

    /**
     * Does the page's process still answer? Frozen, it would leave a dead screen without Android ever saying so:
     * it is closed, and Hotwire loads the page again in a new one.
     */
    private fun checkPulse() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        val session = navigator.session
        if (session.isRenderProcessGone) return
        val webView = session.webView
        val noAnswer = Runnable {
            // Replaced meanwhile: this one no longer matters.
            if (navigator.session !== session || session.isRenderProcessGone) return@Runnable
            note("Page qui ne répond plus, fermée pour être rechargée")
            webView.webViewRenderProcess?.terminate()
        }
        clock.postDelayed(noAnswer, PULSE)
        webView.evaluateJavascript("1") { clock.removeCallbacks(noAnswer) }
    }

    /** Loads the page again; on a WebView that never loaded anything, Hotwire's own refresh does nothing. */
    private fun retry() {
        if (navigator.session.webView.url != null) refresh(displayProgress = true)
        else navigator.route(location, VisitOptions(action = VisitAction.REPLACE))
    }

    private fun note(event: String) {
        context?.let { CrashReport.note(it, "$event : $location") }
    }

    @SuppressLint("InflateParams")
    override fun createErrorView(error: VisitError): View =
        layoutInflater.inflate(R.layout.error_server, null).apply {
            findViewById<TextView>(R.id.error_detail).text = getString(R.string.error_detail, error.description)
            findViewById<View>(R.id.retry).setOnClickListener { retry() }
        }

    private companion object {
        const val PATIENCE = 20_000L // on screen, without the page
        const val PULSE = 6_000L
    }
}
