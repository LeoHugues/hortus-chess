package app.hortuschess

import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.core.turbo.visit.VisitAction
import dev.hotwire.core.turbo.visit.VisitOptions
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * The pages' « Retour » buttons (assets/controllers/navigation_controller.ts): the same as Android's back, the
 * screen before. On the first screen (a page opened from a notification), the page's own way back, in its place.
 *
 * And what is open over the page (assets/chess/ui/closeOnBack.ts): a sheet, a celebration, that Android's back
 * closes first (MainActivity); the page says when there is one (`layers`), and when it had nothing to close
 * after all (`pass`).
 */
class NavigationComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        val activity = delegate.destination.fragment.activity ?: return
        when (message.event) {
            "layers" -> {
                val open = runCatching { JSONObject(message.jsonData).optBoolean("open") }.getOrDefault(false)
                val navigator = delegate.destination.navigator
                activity.runOnUiThread { (activity as? MainActivity)?.onLayers(navigator, open) }
            }
            "pass" -> activity.runOnUiThread { (activity as? MainActivity)?.goBack(askPage = false) }
            "back" -> back(message)
        }
    }

    private fun back(message: Message) {
        val fallback = runCatching { JSONObject(message.jsonData).optString("fallback") }.getOrDefault("")
        val navigator = delegate.destination.navigator
        val activity = delegate.destination.fragment.activity ?: return
        activity.runOnUiThread {
            if (!navigator.isAtStartDestination()) {
                navigator.pop()
            } else if (fallback.isNotBlank()) {
                navigator.route(fallback, VisitOptions(action = VisitAction.REPLACE))
            }
        }
    }
}
