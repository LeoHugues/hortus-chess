package app.hortuschess

import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * « Appli Android » in the profile (assets/controllers/app_update_controller.ts): the version running,
 * and « Rechercher une mise à jour », which looks at once and installs the newer build (Updater).
 */
class UpdateComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        when (message.event) {
            "version" -> replyTo("version", JSONObject().put("version", BuildConfig.VERSION_NAME).toString())
            "check" -> {
                val activity = delegate.destination.fragment.activity ?: return
                Updater.check(activity, now = true) { result ->
                    val data = JSONObject().put("version", BuildConfig.VERSION_NAME).put("status", result.status)
                    result.version?.let { data.put("latest", it) }
                    replyTo("check", data.toString())
                }
            }
        }
    }
}
