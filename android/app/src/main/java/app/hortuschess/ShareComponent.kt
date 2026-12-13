package app.hortuschess

import android.content.Intent
import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * The phone's share sheet for a text from the page (an invitation link: assets/controllers/share_controller.ts),
 * to send it by WhatsApp, SMS, e-mail…
 */
class ShareComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        if (message.event != "share") return
        val text = runCatching { JSONObject(message.jsonData).optString("text") }.getOrDefault("")
        if (text.isBlank()) return
        val activity = delegate.destination.fragment.activity ?: return
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
        activity.startActivity(Intent.createChooser(send, null))
    }
}
