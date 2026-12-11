package app.hortuschess

import android.annotation.SuppressLint
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import dev.hotwire.core.turbo.errors.VisitError
import dev.hotwire.navigation.destinations.HotwireDestinationDeepLink
import dev.hotwire.navigation.fragments.HotwireWebFragment

/** Every page of the app. Hortus Chess draws its own headers, so there is no native toolbar. */
@HotwireDestinationDeepLink(uri = "hotwire://fragment/web")
class WebFragment : HotwireWebFragment() {
    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View =
        inflater.inflate(R.layout.fragment_web, container, false)

    @SuppressLint("InflateParams")
    override fun createErrorView(error: VisitError): View =
        layoutInflater.inflate(R.layout.error_server, null).apply {
            findViewById<TextView>(R.id.error_detail).text = getString(R.string.error_detail, error.description())
            findViewById<View>(R.id.retry).setOnClickListener { refresh(displayProgress = true) }
        }
}
