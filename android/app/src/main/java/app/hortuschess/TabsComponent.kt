package app.hortuschess

import dev.hotwire.core.bridge.BridgeComponent
import dev.hotwire.core.bridge.BridgeDelegate
import dev.hotwire.core.bridge.Message
import dev.hotwire.navigation.destinations.HotwireDestination
import org.json.JSONObject

/**
 * The tab bar, told by every page what it should say (assets/controllers/native_tabs_controller.ts): how many games
 * wait for the player (the badge on « Jouer »), how many notices are unread (the dot on « Accueil »), and whether a
 * player is signed in. Its name in the user agent tells the server that the app draws the bar (src/Native/NativeTabs.php).
 */
class TabsComponent(
    name: String,
    private val delegate: BridgeDelegate<HotwireDestination>,
) : BridgeComponent<HotwireDestination>(name, delegate) {

    override fun onReceive(message: Message) {
        if (message.event != "state") return
        val data = runCatching { JSONObject(message.jsonData) }.getOrNull() ?: return
        val activity = delegate.destination.fragment.activity as? MainActivity ?: return
        val destination = delegate.destination
        activity.runOnUiThread {
            activity.onPageState(
                destination,
                signedIn = data.optBoolean("signedIn"),
                turns = data.optInt("turns"),
                unread = data.optInt("unread"),
            )
        }
    }
}
