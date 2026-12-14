package app.hortuschess

import android.view.WindowManager
import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * The screen kept on while a board is shown (assets/controllers/keep_awake_controller.ts): every page says
 * whether it wants it, so that leaving a game lets the phone dim and lock again as usual.
 */
class ScreenComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        if (message.event != "keepAwake") return
        val on = runCatching { JSONObject(message.jsonData).optBoolean("on") }.getOrDefault(false)
        val activity = delegate.destination.fragment.activity ?: return
        activity.runOnUiThread {
            if (on) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }
}
